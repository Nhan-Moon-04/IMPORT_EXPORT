/**
 * IMEX N — Bộ lọc, Sắp xếp & Tổng hợp Đa chiều cho Tra Cứu (searchFilters.js)
 */

export function parseLooseNumber(raw) {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim().replace(/[^\d.,-]/g, '');
  if (!s || s === '-' || s === '.' || s === ',') return null;
  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  if (hasDot && hasComma) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.')
      ? s.replace(/\./g, '').replace(/,/g, '.')
      : s.replace(/,/g, '');
  } else if (hasComma) {
    s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(/,/g, '.');
  } else if (hasDot && /^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function approxEq(a, b) {
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return false;
  return Math.abs(na - nb) <= Math.max(0.5, Math.abs(nb) * 0.002);
}

/**
 * Lọc danh sách Lô hàng theo toàn bộ điều kiện trên trang Tra cứu
 */
export function filterShipments(shipments, state) {
  const kw = (state.keyword || '').trim().toLowerCase();
  const kwNum = kw && /^[\d.,]+$/.test(kw) ? parseLooseNumber(kw) : null;
  const exactW = parseLooseNumber(state.exactWeight);
  const minW = parseLooseNumber(state.minWeight);
  const maxW = parseLooseNumber(state.maxWeight);
  const exactA = parseLooseNumber(state.exactAmount);
  const minA = parseLooseNumber(state.minAmount);
  const maxA = parseLooseNumber(state.maxAmount);
  const invalidDate = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);

  const selectedPartners = new Set((state.partnerKeys || []).map(x => String(x).toLowerCase()));
  const selectedProducts = new Set((state.productKeys || []).map(x => String(x).toLowerCase()));

  const list = shipments.filter(s => {
    if (state.flowType !== 'ALL' && s.type !== state.flowType) return false;
    if (state.statusFilter !== 'ALL' && s.status !== state.statusFilter) return false;
    if (state.channelFilter !== 'ALL') {
      if (s.customsChannel === null || String(s.customsChannel) !== String(state.channelFilter)) return false;
    }

    if (!invalidDate) {
      if (state.dateFrom && (!s.date || s.date < state.dateFrom)) return false;
      if (state.dateTo && (!s.date || s.date > state.dateTo)) return false;
    }

    if (selectedPartners.size > 0) {
      const pKey = String(s.partnerName || '').toLowerCase();
      if (!selectedPartners.has(pKey) && !selectedPartners.has(String(s.partnerId || '').toLowerCase())) {
        return false;
      }
    }

    if (selectedProducts.size > 0) {
      const hitProd = s.items.some(it =>
        selectedProducts.has(String(it.sku || '').toLowerCase()) ||
        selectedProducts.has(String(it.productId || '').toLowerCase())
      );
      if (!hitProd) return false;
    }

    // Weight filters
    if (exactW !== null) {
      const hitW = approxEq(s.totalQuantity, exactW) || approxEq(s.totalGrossWeight, exactW) || s.items.some(i => approxEq(i.quantity, exactW));
      if (!hitW) return false;
    }
    if (minW !== null && s.totalQuantity < minW) return false;
    if (maxW !== null && s.totalQuantity > maxW) return false;

    // Amount filters
    if (exactA !== null) {
      const hitA = approxEq(s.totalValue, exactA) || s.invoiceValues.some(v => approxEq(v, exactA)) || s.items.some(i => approxEq(i.totalAmount, exactA));
      if (!hitA) return false;
    }
    if (minA !== null && s.totalValue < minA) return false;
    if (maxA !== null && s.totalValue > maxA) return false;

    // Keyword (text or smart numeric)
    if (kw) {
      const hay = [
        s.shipmentCode,
        s.partnerName,
        s.partnerCountry,
        s.blNumber,
        s.vesselName,
        s.portOfLoading,
        s.portOfDischarge,
        s.statusVi,
        s.notes,
        ...s.invoiceNumbers,
        ...s.contractNumbers,
        ...s.declarationNumbers,
        ...s.containerNumbers,
        ...s.items.map(i => `${i.sku} ${i.productName} ${i.hsCode}`)
      ].filter(Boolean).join(' ').toLowerCase();

      const textHit = hay.includes(kw);
      const numHit = kwNum !== null && (
        approxEq(s.totalQuantity, kwNum) ||
        approxEq(s.totalValue, kwNum) ||
        approxEq(s.customsTaxVnd, kwNum) ||
        s.invoiceValues.some(v => approxEq(v, kwNum)) ||
        s.items.some(i => approxEq(i.quantity, kwNum) || approxEq(i.totalAmount, kwNum) || approxEq(i.unitPrice, kwNum))
      );
      if (!textHit && !numHit) return false;
    }

    return true;
  });

  // Sort shipments
  const dir = state.sortDir === 'asc' ? 1 : -1;
  list.sort((a, b) => {
    switch (state.sortCol) {
      case 'shipmentCode': return a.shipmentCode.localeCompare(b.shipmentCode, 'vi') * dir;
      case 'partnerName': return a.partnerName.localeCompare(b.partnerName, 'vi') * dir;
      case 'totalQuantity': return (a.totalQuantity - b.totalQuantity) * dir;
      case 'totalValue': return (a.totalValue - b.totalValue) * dir;
      case 'customsTaxVnd': return (a.customsTaxVnd - b.customsTaxVnd) * dir;
      case 'date':
      default:
        return String(a.date || '').localeCompare(String(b.date || '')) * dir;
    }
  });

  return list;
}

/**
 * Tổng hợp theo Mặt hàng Sợi từ danh sách Lô hàng đã lọc
 */
export function buildProductGroups(filteredShipments, state) {
  const selectedProducts = new Set((state.productKeys || []).map(x => String(x).toLowerCase()));
  const kw = (state.keyword || '').trim().toLowerCase();
  const map = new Map();

  filteredShipments.forEach(s => {
    s.items.forEach(it => {
      const skuKey = (it.sku || it.productName || 'UNKNOWN').toUpperCase();
      if (selectedProducts.size > 0) {
        if (!selectedProducts.has(skuKey.toLowerCase()) && !selectedProducts.has(String(it.productId || '').toLowerCase())) {
          return;
        }
      }
      if (!map.has(skuKey)) {
        map.set(skuKey, {
          key: skuKey,
          productId: it.productId,
          sku: it.sku || '—',
          productName: it.productName || '—',
          hsCode: it.hsCode || '',
          unit: it.unit || 'kg',
          importQty: 0,
          exportQty: 0,
          totalQty: 0,
          totalUsd: 0,
          totalVnd: 0,
          minPrice: Infinity,
          maxPrice: 0,
          priceSum: 0,
          priceCount: 0,
          shipmentIds: new Set(),
          history: []
        });
      }
      const g = map.get(skuKey);
      if (s.type === 'Export') g.exportQty += it.quantity;
      else g.importQty += it.quantity;
      g.totalQty += it.quantity;
      if (s.isVnd) g.totalVnd += it.totalAmount;
      else g.totalUsd += it.totalAmount;

      if (it.unitPrice > 0 && !s.isVnd) {
        if (it.unitPrice < g.minPrice) g.minPrice = it.unitPrice;
        if (it.unitPrice > g.maxPrice) g.maxPrice = it.unitPrice;
        g.priceSum += it.unitPrice;
        g.priceCount++;
      }

      g.shipmentIds.add(s.id);
      g.history.push({
        shipmentId: s.id,
        shipmentCode: s.shipmentCode,
        type: s.type,
        date: s.date,
        partnerName: s.partnerName,
        invoiceNumber: s.invoiceNumbers.join(', '),
        declarationNumber: s.declarationNumbers.join(', '),
        quantity: it.quantity,
        unit: it.unit,
        unitPrice: it.unitPrice,
        totalAmount: it.totalAmount,
        currency: s.currency,
        isVnd: s.isVnd
      });
    });
  });

  const groups = Array.from(map.values()).map(g => ({
    ...g,
    shipmentCount: g.shipmentIds.size,
    avgPrice: g.priceCount > 0 ? g.priceSum / g.priceCount : 0,
    minPrice: Number.isFinite(g.minPrice) ? g.minPrice : 0
  }));

  // Nếu từ khóa khớp tên mặt hàng, đưa mặt hàng khớp trực tiếp lên đầu
  groups.sort((a, b) => {
    if (kw) {
      const aHit = (`${a.sku} ${a.productName} ${a.hsCode}`).toLowerCase().includes(kw) ? 1 : 0;
      const bHit = (`${b.sku} ${b.productName} ${b.hsCode}`).toLowerCase().includes(kw) ? 1 : 0;
      if (aHit !== bHit) return bHit - aHit;
    }
    return b.totalQty - a.totalQty;
  });

  return groups;
}

/**
 * Tổng hợp theo Đối tác (NCC / Khách hàng) từ danh sách Lô hàng đã lọc
 */
export function buildPartnerGroups(filteredShipments) {
  const map = new Map();

  filteredShipments.forEach(s => {
    const key = `${s.type}::${s.partnerName}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        partnerName: s.partnerName,
        partnerCountry: s.partnerCountry || '',
        role: s.type === 'Export' ? 'Khách hàng' : 'Nhà cung cấp',
        type: s.type,
        shipmentCount: 0,
        totalQty: 0,
        totalUsd: 0,
        totalVnd: 0,
        customsTaxVnd: 0,
        lastDate: '',
        shipments: []
      });
    }
    const g = map.get(key);
    g.shipmentCount++;
    g.totalQty += s.totalQuantity;
    g.totalUsd += s.totalUsd;
    g.totalVnd += s.totalVnd;
    g.customsTaxVnd += s.customsTaxVnd;
    if (s.date && s.date > g.lastDate) g.lastDate = s.date;
    g.shipments.push(s);
  });

  return Array.from(map.values()).sort((a, b) => (b.totalUsd + b.totalVnd / 25000) - (a.totalUsd + a.totalVnd / 25000));
}

/**
 * Lọc danh sách Chứng từ (Invoice, Sales Contract, Packing List, B/L, Tờ khai HQ)
 */
export function filterTradeDocuments(documentsIndex, filteredShipments, state) {
  const allowedShpIds = new Set(filteredShipments.map(s => String(s.id).toLowerCase()));
  const kw = (state.keyword || '').trim().toLowerCase();

  return documentsIndex
    .filter(d => {
      if (d.shipmentId && !allowedShpIds.has(String(d.shipmentId).toLowerCase())) return false;
      if (state.flowType !== 'ALL' && d.shipmentType !== state.flowType) return false;
      if (state.docKindFilter && state.docKindFilter !== 'ALL' && d.docKind !== state.docKindFilter) return false;
      if (kw) {
        const hay = [d.docNumber, d.docKindLabel, d.shipmentCode, d.partnerName, d.extraInfo, d.statusText].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    })
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

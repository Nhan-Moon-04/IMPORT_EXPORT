/**
 * IMEX N — Barrel & Route Delegator cho Phân hệ Hải quan (customs.js)
 * Toàn bộ nghiệp vụ Tờ khai Hải quan điện tử VNACCS/VCIS & Bộ giải mã Excel 7N/7X
 * đã được tách mô-đun độc lập sang customsDeclarations.js và vnaccsExcelParser.js.
 */
import {
  renderCustomsDeclarations,
  openCreateCustomsModal,
  openCustomsDetailDrawer,
  printCustomsVNACCS
} from './customsDeclarations.js';

import {
  parseCustomsMeta,
  parseCustomsDeclarationExcel,
  findBestMatchingProduct
} from './vnaccsExcelParser.js';

export {
  renderCustomsDeclarations,
  openCreateCustomsModal,
  openCustomsDetailDrawer,
  printCustomsVNACCS,
  parseCustomsMeta,
  parseCustomsDeclarationExcel,
  findBestMatchingProduct
};

export async function renderCustoms(container) {
  return renderCustomsDeclarations(container);
}

/**
 * IMEX N — Finance Module Router (/costs, /payments, /cost-allocation)
 * Delegates cleanly to modular views in financeViews.js.
 */
import {
  renderImportValuesPage,
  renderPaymentsPage,
  renderCostAllocationPage
} from './financeViews.js';

export function renderFinance(container, subTab = 'costs') {
  if (subTab === 'payments') {
    return renderPaymentsPage(container);
  }
  if (subTab === 'cost-allocation') {
    return renderCostAllocationPage(container);
  }
  return renderImportValuesPage(container);
}

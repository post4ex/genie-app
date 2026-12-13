// ============================================================================
// INTL-CALCULATIONS — ESM port of WEBAPP/utils/intl-calculations.js for the
// React Global booking tab (BookIntl parity).
// Intl API base rates are Ex-GST:
//   FRIGHT = baseCost + (baseCost * ratePct / 100) + addFlat
//   Default: ratePct = 20 (%), addFlat = 100 (₹) — both editable on web's
//   helper table. GST is always 18% on the taxable amount (handled by the
//   shared calculateAllCharges with GST_INC forced to 'E').
// ============================================================================

export function calculateIntlFreight(baseCost, ratePct, addFlat) {
  const base = Number(baseCost) || 0;
  if (!(base > 0)) return 0;
  const pct = isNaN(ratePct) ? 20 : Number(ratePct);
  const flat = isNaN(addFlat) ? 100 : Number(addFlat);
  const fright = base + (base * pct / 100) + flat;
  return fright > 0 ? fright : 0;
}

export function getIntlHelperTableData(chgWt, customerCode, intlMatch) {
  const wt = Math.max(Number(chgWt) || 0, Number(intlMatch?.chargeable_weight || 0));
  const weightCeiling = intlMatch?.chargeable_weight
    ? Math.max(Number(chgWt) || 0, Number(intlMatch.chargeable_weight))
    : (Math.ceil(wt * 2) / 2);

  const weightZone = intlMatch?.product_code || 'INTL';
  const rateUid = intlMatch ? `${customerCode || 'INTL'}-${intlMatch.product_code || 'INTL'}` : '---';

  return {
    weight_ceiling: weightCeiling.toFixed(2),
    weight_zone: weightZone,
    rate_uid: rateUid,
    rate: intlMatch ? '20' : '---',
    add_rate: intlMatch ? '100' : '---',
  };
}

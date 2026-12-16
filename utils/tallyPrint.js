import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as docgen from './docgen';
import { bundleHtmlAsPdf } from './pdf';

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export const fmtMoney = (n) =>
  `&#8377;${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fmtDateTally = (val) => {
  if (!val) return '—';
  const n = Number(val);
  const d = !Number.isNaN(n) && n > 100000 ? new Date(n) : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export function numToWords(n) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  n = Math.round(Math.abs(Number(n) || 0));
  if (!n) return 'Zero';
  if (n < 20) return a[n];
  if (n < 100) return b[Math.floor(n / 10)] + (n % 10 ? ` ${a[n % 10]}` : '');
  if (n < 1000) return `${a[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${numToWords(n % 100)}` : ''}`;
  if (n < 100000) return `${numToWords(Math.floor(n / 1000))} Thousand${n % 1000 ? ` ${numToWords(n % 1000)}` : ''}`;
  if (n < 10000000) return `${numToWords(Math.floor(n / 100000))} Lakh${n % 100000 ? ` ${numToWords(n % 100000)}` : ''}`;
  return `${numToWords(Math.floor(n / 10000000))} Crore${n % 10000000 ? ` ${numToWords(n % 10000000)}` : ''}`;
}

const TALLY_CSS = `
  * { box-sizing: border-box; }
  body { font-family: Arial, "Helvetica Neue", Helvetica, sans-serif; font-size: 11px; line-height: 1.35; color: #000; margin: 0; padding: 14px; background: #fff; }
  .t-wrap { max-width: 820px; margin: auto; border: 1.5px solid #000; background: #fff; }
  .t-head { text-align: center; border-bottom: 1.5px solid #000; padding: 6px 10px; position: relative; }
  .t-title { font-size: 15px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px; }
  .t-sub { font-size: 10px; color: #222; margin-top: 2px; }
  .t-tag { font-size: 9px; font-weight: bold; position: absolute; right: 10px; top: 7px; }
  .t-grid { display: grid; grid-template-columns: 54% 46%; border-bottom: 1.5px solid #000; }
  .t-col-l { border-right: 1px solid #000; padding: 7px 9px; }
  .t-col-r { padding: 0; }
  .t-meta { width: 100%; border-collapse: collapse; font-size: 10.5px; height: 100%; }
  .t-meta td { padding: 3.5px 6px; border-bottom: 1px solid #000; vertical-align: top; }
  .t-meta tr:last-child td { border-bottom: none; }
  .t-meta .mc { border-right: 1px solid #000; width: 50%; }
  .t-tbl { width: 100%; border-collapse: collapse; font-size: 10.5px; border-bottom: 1.5px solid #000; }
  .t-tbl th { background: #f2f2f2; border-bottom: 1.5px solid #000; border-right: 1px solid #000; padding: 5px 6px; font-weight: bold; text-align: left; }
  .t-tbl th:last-child, .t-tbl td:last-child { border-right: none; }
  .t-tbl td { padding: 4.5px 6px; border-bottom: 1px solid #999; border-right: 1px solid #000; vertical-align: middle; }
  .t-tot td { border-top: 1.5px solid #000; border-bottom: none; font-weight: bold; background: #fafafa; padding: 6px; }
  .tc { text-align: center !important; } .tr { text-align: right !important; }
  .t-foot-grid { display: grid; grid-template-columns: 58% 42%; border-bottom: 1.5px solid #000; }
  .t-words { padding: 7px 9px; border-right: 1px solid #000; display: flex; flex-direction: column; justify-content: space-between; }
  .t-tax { padding: 6px 9px; }
  .t-tax table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
  .t-tax td { padding: 2.5px 0; border-bottom: 1px solid #ddd; }
  .t-sig { display: grid; grid-template-columns: 60% 40%; }
  .t-decl { padding: 7px 9px; border-right: 1px solid #000; font-size: 9.5px; }
  .t-auth { padding: 7px 9px; text-align: right; display: flex; flex-direction: column; justify-content: space-between; min-height: 70px; }
  .t-note { text-align: center; font-size: 9px; padding: 3px; font-weight: bold; background: #fafafa; border-top: 1px solid #000; }
  @media print { @page { size: A4 portrait; margin: 8mm; } body { padding: 0; } }
`;

export function buildTallyVoucherHtml({
  voucherType = 'LEDGER VOUCHER',
  docNo = 'N/A',
  date = '',
  status = 'POSTED',
  branchName = 'POST4EX LOGISTICS',
  branchCode = 'MAIN',
  branchGstin = '',
  branchAddress = '',
  partyLabel = 'Party',
  partyName = '—',
  partyCode = '',
  partyGstin = '',
  partyAddress = '',
  referenceLabel = 'Reference',
  referenceValue = '—',
  amount = 0,
  taxable = 0,
  cgst = 0,
  sgst = 0,
  igst = 0,
  narration = '',
  entries = [],
  extraMeta = [],
}) {
  const totalAmt = Number(amount || 0);
  const totalTax = Number(cgst || 0) + Number(sgst || 0) + Number(igst || 0);
  const taxableVal = Number(taxable || (totalTax > 0 ? Math.max(0, totalAmt - totalTax) : totalAmt));
  const list = Array.isArray(entries) ? entries : [];
  let sumDr = 0;
  let sumCr = 0;
  const rowsHtml = list.length
    ? list.map((e, idx) => {
        const dr = Number(e.debit || 0);
        const cr = Number(e.credit || 0);
        sumDr += dr;
        sumCr += cr;
        return `<tr>
          <td class="tc">${idx + 1}</td>
          <td><b>${esc(e.account_code || '—')}</b></td>
          <td>${esc(e.account_name || e.account_code || '—')}</td>
          <td>${esc(e.memo || narration || '—')}</td>
          <td class="tr">${dr > 0 ? fmtMoney(dr) : '—'}</td>
          <td class="tr">${cr > 0 ? fmtMoney(cr) : '—'}</td>
        </tr>`;
      }).join('')
    : `<tr>
        <td class="tc">1</td>
        <td><b>VCH</b></td>
        <td>${esc(partyName || voucherType)}</td>
        <td>${esc(narration || voucherType)}</td>
        <td class="tr">${fmtMoney(totalAmt)}</td>
        <td class="tr">${fmtMoney(totalAmt)}</td>
      </tr>`;

  const dispDr = list.length ? sumDr : totalAmt;
  const dispCr = list.length ? sumCr : totalAmt;
  const extraRowsHtml = extraMeta.slice(0, 2).map(([k, v]) => `
    <tr><td class="mc"><b>${esc(k)}</b><br>${esc(v || '—')}</td><td></td></tr>
  `).join('');

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(voucherType)} - ${esc(docNo)}</title>
  <style>${TALLY_CSS}</style></head><body><div class="t-wrap">
    <div class="t-head">
      <div class="t-title">${esc(voucherType)}</div>
      <div class="t-sub">${esc(branchName)} (${esc(branchCode)})${branchGstin ? ` · GSTIN: ${esc(branchGstin)}` : ''}</div>
      <div class="t-tag">(${esc(String(status || 'POSTED').toUpperCase())})</div>
    </div>
    <div class="t-grid">
      <div class="t-col-l">
        <div style="font-size:10px;color:#555;text-transform:uppercase;font-weight:bold;">${esc(partyLabel)}</div>
        <div style="font-size:12.5px;font-weight:bold;margin:2px 0;">${esc(partyName || '—')}</div>
        ${partyAddress ? `<div>${esc(partyAddress)}</div>` : ''}
        ${partyCode ? `<div><b>Code:</b> ${esc(partyCode)}</div>` : ''}
        ${partyGstin ? `<div><b>GSTIN:</b> ${esc(partyGstin)}</div>` : ''}
        ${branchAddress ? `<div style="margin-top:4px;font-size:9.5px;color:#444;"><b>Branch Addr:</b> ${esc(branchAddress)}</div>` : ''}
      </div>
      <div class="t-col-r">
        <table class="t-meta">
          <tr>
            <td class="mc"><b>Voucher No.</b><br><b>${esc(docNo)}</b></td>
            <td><b>Date</b><br><b>${esc(fmtDateTally(date))}</b></td>
          </tr>
          <tr>
            <td class="mc"><b>${esc(referenceLabel)}</b><br>${esc(referenceValue || '—')}</td>
            <td><b>Branch</b><br>${esc(branchCode)}</td>
          </tr>
          ${extraRowsHtml}
        </table>
      </div>
    </div>
    <table class="t-tbl">
      <thead><tr>
        <th class="tc" style="width:32px;">Sr</th>
        <th style="width:72px;">Code</th>
        <th style="width:175px;">Particulars / Account</th>
        <th>Memo / Narration</th>
        <th class="tr" style="width:95px;">Debit (&#8377;)</th>
        <th class="tr" style="width:95px;">Credit (&#8377;)</th>
      </tr></thead>
      <tbody>
        ${rowsHtml}
        <tr class="t-tot">
          <td colspan="4" class="tr">Total</td>
          <td class="tr">${fmtMoney(dispDr)}</td>
          <td class="tr">${fmtMoney(dispCr)}</td>
        </tr>
      </tbody>
    </table>
    <div class="t-foot-grid">
      <div class="t-words">
        <div>
          <div style="font-size:10px;"><b>Amount (in words):</b></div>
          <div style="font-weight:bold;margin-top:2px;">INR Indian Rupees ${esc(numToWords(totalAmt))} Only</div>
        </div>
        <div style="margin-top:8px;font-size:10px;"><b>Narration:</b> ${esc(narration || '—')}</div>
      </div>
      <div class="t-tax">
        <table>
          <tr><td>Taxable / Base Value:</td><td class="tr"><b>${fmtMoney(taxableVal)}</b></td></tr>
          ${cgst > 0 ? `<tr><td>CGST:</td><td class="tr">${fmtMoney(cgst)}</td></tr>` : ''}
          ${sgst > 0 ? `<tr><td>SGST:</td><td class="tr">${fmtMoney(sgst)}</td></tr>` : ''}
          ${igst > 0 ? `<tr><td>IGST:</td><td class="tr">${fmtMoney(igst)}</td></tr>` : ''}
          ${totalTax > 0 ? `<tr><td>Total Tax:</td><td class="tr">${fmtMoney(totalTax)}</td></tr>` : ''}
          <tr style="border-top:1.5px solid #000;border-bottom:none;font-weight:bold;font-size:11.5px;">
            <td style="padding-top:4px;">Voucher Total:</td>
            <td class="tr" style="padding-top:4px;">${fmtMoney(totalAmt)}</td>
          </tr>
        </table>
      </div>
    </div>
    <div class="t-sig">
      <div class="t-decl">
        <b>Declaration:</b> Verified double-entry ledger voucher.<br>
        All disputes subject to local branch jurisdiction.
      </div>
      <div class="t-auth">
        <div style="font-size:10px;">for <b>${esc(branchName)}</b></div>
        <div style="font-weight:bold;font-size:10.5px;">Authorised Signatory</div>
      </div>
    </div>
    <div class="t-note">This is a Computer Generated Document</div>
  </div></body></html>`;
}

export function buildTallyStatementHtml({
  title = 'LEDGER STATEMENT',
  subtitle = '',
  branchCode = 'MAIN',
  metaPairs = [],
  columns = [],
  rows = [],
  totalsRow = null,
}) {
  const metaHtml = metaPairs.length
    ? `<div style="display:flex;flex-wrap:wrap;gap:14px;padding:7px 10px;border-bottom:1.5px solid #000;background:#fafafa;font-size:10.5px;">
        ${metaPairs.map(([k, v]) => `<div><b>${esc(k)}:</b> ${esc(v ?? '—')}</div>`).join('')}
      </div>`
    : '';
  const thHtml = columns.map((c) => `<th class="${c.align === 'right' ? 'tr' : c.align === 'center' ? 'tc' : ''}">${esc(c.label)}</th>`).join('');
  const bodyHtml = rows.length
    ? rows.map((r) => `<tr>${columns.map((c, idx) => `<td class="${c.align === 'right' ? 'tr' : c.align === 'center' ? 'tc' : ''}">${esc(r[idx] ?? '—')}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${columns.length}" class="tc" style="padding:14px;color:#666;">No records</td></tr>`;
  const totHtml = totalsRow
    ? `<tr class="t-tot">${columns.map((c, idx) => `<td class="${c.align === 'right' ? 'tr' : c.align === 'center' ? 'tc' : ''}">${esc(totalsRow[idx] ?? '')}</td>`).join('')}</tr>`
    : '';

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(title)}</title>
  <style>${TALLY_CSS}</style></head><body><div class="t-wrap">
    <div class="t-head">
      <div class="t-title">${esc(title)}</div>
      <div class="t-sub">${esc(subtitle || `Branch ${branchCode}`)} · Generated ${esc(fmtDateTally(Date.now()))}</div>
    </div>
    ${metaHtml}
    <table class="t-tbl">
      <thead><tr>${thHtml}</tr></thead>
      <tbody>${bodyHtml}${totHtml}</tbody>
    </table>
    <div class="t-note">POST4EX LEDGER · Computer Generated Statement</div>
  </div></body></html>`;
}

export async function printTallyHtml(title, html) {
  if (Platform.OS === 'web') {
    docgen.openDocInNewTab(title, html);
  } else {
    await Print.printAsync({ html });
  }
}

export async function exportTallyPdf(title, html, fileName) {
  const cleanTitle = String(fileName || title || 'document').replace(/\.pdf$/i, '');
  return bundleHtmlAsPdf({
    title: cleanTitle,
    html,
    fullHtml: html,
    onFallback: () => docgen.openDocInNewTab(cleanTitle, html),
  });
}

export async function buildVoucherHtmlWithFetch(apiCall, docNo, opts = {}) {
  let full = null;
  if (apiCall && docNo) {
    try {
      full = await apiCall(`/api/ledger/transactions/${encodeURIComponent(docNo)}`);
    } catch (_) {}
  }
  const f = full || {};
  const meta = f.metadata || opts.metadata || {};
  const client = f.client || {};
  const vendor = f.vendor || {};
  const br = (typeof f.branch === 'object' && f.branch) ? f.branch : {};
  const entries = Array.isArray(f.entries) && f.entries.length ? f.entries : (opts.entries || []);
  return buildTallyVoucherHtml({
    ...opts,
    docNo: f.doc_no || opts.docNo || docNo,
    date: f.doc_date || opts.date,
    status: f.status || opts.status || 'POSTED',
    branchCode: br.code || f.branch_code || opts.branchCode || 'MAIN',
    branchName: br.name || opts.branchName || `Logistics Hub (${br.code || f.branch_code || opts.branchCode || 'MAIN'})`,
    branchGstin: br.gstin || opts.branchGstin || '',
    branchAddress: [br.address, br.city, br.state, br.pincode].filter(Boolean).join(', ') || opts.branchAddress || '',
    partyName: client.name || vendor.name || meta.client_name || meta.supplier_name || opts.partyName || '—',
    partyCode: client.code || vendor.code || meta.client_code || meta.supplier_code || f.ref_no || opts.partyCode || '',
    partyGstin: client.gstin || vendor.gstin || meta.client_gstin || opts.partyGstin || '',
    partyAddress: [client.address || vendor.address, client.city || vendor.city, client.state || vendor.state].filter(Boolean).join(', ') || opts.partyAddress || '',
    amount: f.total_amount ?? opts.amount ?? 0,
    taxable: meta.taxable_amount ?? opts.taxable ?? 0,
    cgst: meta.cgst ?? opts.cgst ?? 0,
    sgst: meta.sgst ?? opts.sgst ?? 0,
    igst: meta.igst ?? opts.igst ?? 0,
    narration: f.narration || opts.narration || '',
    entries,
  });
}

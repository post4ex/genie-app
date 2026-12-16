import { Platform, Share } from 'react-native';
import * as Print from 'expo-print';
import { File as FSFile, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as docgen from './docgen';

const fmtDate = (val) => {
  if (!val) return '—';
  const n = Number(val);
  const d = !Number.isNaN(n) && n > 100000 ? new Date(n) : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const sortShipments = (shipments) =>
  [...(Array.isArray(shipments) ? shipments : [])].sort(
    (a, b) => Number(a.ORDER_DATE || a.TIME_STAMP || 0) - Number(b.ORDER_DATE || b.TIME_STAMP || 0),
  );

function normalizeInvoiceTax(b2b, branch, invNum, cgst, sgst, igst) {
  const isExempt = (b2b?.GST_INC === 'N') || String(invNum || '').toUpperCase().startsWith('BOS-');
  if (isExempt) return { cgst: 0, sgst: 0, igst: 0 };
  const totalTax = (+cgst || 0) + (+sgst || 0) + (+igst || 0);
  if (totalTax <= 0) return { cgst: 0, sgst: 0, igst: 0 };
  const cState = String(b2b?.CODE_STATE || b2b?.GST_CODE || '').trim();
  const bState = String(branch?.CODE_STATE || branch?.GST_CODE || '05').trim();
  if (Boolean(cState && bState && cState !== bState)) {
    return { cgst: 0, sgst: 0, igst: +totalTax.toFixed(2) };
  }
  const half = +(totalTax / 2).toFixed(2);
  return { cgst: half, sgst: +(totalTax - half).toFixed(2), igst: 0 };
}

function numToWords(n) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  n = Math.round(n);
  if (!n) return 'Zero';
  if (n < 20) return a[n];
  if (n < 100) return b[Math.floor(n / 10)] + (n % 10 ? ` ${a[n % 10]}` : '');
  if (n < 1000) return `${a[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${numToWords(n % 100)}` : ''}`;
  if (n < 100000) return `${numToWords(Math.floor(n / 1000))} Thousand${n % 1000 ? ` ${numToWords(n % 1000)}` : ''}`;
  if (n < 10000000) return `${numToWords(Math.floor(n / 100000))} Lakh${n % 100000 ? ` ${numToWords(n % 100000)}` : ''}`;
  return `${numToWords(Math.floor(n / 10000000))} Crore${n % 10000000 ? ` ${numToWords(n % 10000000)}` : ''}`;
}

function computeTotals(shipments) {
  const t = {
    fright: 0, fuel: 0, cod: 0, topay: 0, fov: 0, eway: 0, awb: 0, pack: 0, dev: 0,
    sgst: 0, cgst: 0, igst: 0, taxable: 0, total: 0, piecs: 0, chgWt: 0,
  };
  shipments.forEach((s) => {
    t.fright += +s.FRIGHT || 0;
    t.fuel += +s.FUEL_CHG || 0;
    t.cod += +s.COD_CHG || 0;
    t.topay += +s.TOPAY_CHG || 0;
    t.fov += +s.FOV_CHG || 0;
    t.eway += +s.EWAY_CHG || 0;
    t.awb += +s.AWB_CHG || 0;
    t.pack += +s.PACK_CHG || 0;
    t.dev += +s.DEV_CHG || 0;
    t.sgst += +s.SGST || 0;
    t.cgst += +s.CGST || 0;
    t.igst += +s.IGST || 0;
    t.taxable += +s.TAXABLE || 0;
    t.total += +s.TOTAL || 0;
    t.piecs += parseInt(s.PIECS || 0, 10) || 0;
    t.chgWt += +s.CHG_WT || 0;
  });
  return t;
}

export function buildTaxInvoiceHtml(inv, rawShipments, b2b = {}, branch = {}) {
  const shipments = sortShipments(rawShipments);
  const clientName = b2b?.B2B_NAME || inv.client_name || inv.code || 'Customer';
  const clientAddress = b2b?.B2B_ADDRESS || '';
  const clientCity = b2b?.B2B_CITY || '';
  const clientState = b2b?.B2B_STATE || '';
  const clientGstin = b2b?.GSTIN || b2b?.ID_GST_PAN_ADHAR || 'Unregistered';
  const clientMobile = b2b?.MOBILE_NUMBER || '';
  const clientGstCode = b2b?.GST_CODE || '';

  const invNum = inv.inv_number || 'N/A';
  const invDate = inv.billed && inv.date ? fmtDate(inv.date) : 'N/A';
  const isBillOfSupply = (b2b?.GST_INC === 'N') || String(invNum).toUpperCase().startsWith('BOS-');
  const docTitle = isBillOfSupply ? 'Bill of Supply' : 'Tax Invoice';

  const branchName = branch?.BRANCH_NAME || inv.branch || 'POST4EX LOGISTICS';
  const branchAddress = branch?.BRANCH_ADDRESS || '';
  const branchCity = branch?.BRANCH_CITY || 'Dehradun';
  const branchState = branch?.BRANCH_STATE || 'Uttarakhand';
  const branchStateCode = branch?.GST_CODE || branch?.CODE_STATE || '05';
  const branchGstin = branch?.BRANCH_GSTIN || '';
  const branchPan = branch?.BRANCH_PAN || '';
  const branchEmail = branch?.BRANCH_EMAIL || '';
  const branchMobile = branch?.BRANCH_MOBILE || '';
  const branchUpi = branch?.BRANCH_UPI || '';
  const branchUpiName = branch?.BRANCH_UPI_NAME || branchName;
  const branchBank = branch?.BRANCH_BANK || branch?.BANK_NAME || 'Bank of Baroda';
  const branchAccNo = branch?.BRANCH_ACCOUNT_NO || branch?.ACCOUNT_NO || '';
  const branchIfsc = branch?.BRANCH_IFSC || branch?.IFSC_CODE || '';

  const t = computeTotals(shipments);
  const tax = normalizeInvoiceTax(b2b, branch, invNum, t.cgst, t.sgst, t.igst);
  const grandTotal = Number(inv.total || t.total || 0);

  const rows = shipments.map((s, i) => `
    <tr class="item-row">
      <td class="tc border-r">${i + 1}</td>
      <td class="border-r">${esc(fmtDate(s.ORDER_DATE))}</td>
      <td class="border-r font-bold">${esc(s.AWB_NUMBER || 'N/A')}${s.CARRIER ? `: ${esc(s.CARRIER)}` : ''}</td>
      <td class="tc border-r">${esc(s.MODE || 'N/A')}</td>
      <td class="tc border-r">${String(s.PIECS || 1).padStart(2, '0')}</td>
      <td class="border-r">${esc(s.DEST_PINCODE || '')}: ${esc(s.DEST_CITY || 'N/A')}</td>
      <td class="tr border-r">${(+s.CHG_WT || 0).toFixed(2)}</td>
      <td class="tr">&#8377;${(+s.FRIGHT || 0).toFixed(2)}</td>
    </tr>`).join('');

  const qrUrl = branchUpi
    ? `https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=upi://pay?pa=${encodeURIComponent(branchUpi)}%26pn=${encodeURIComponent(branchUpiName)}%26am=${grandTotal.toFixed(2)}%26cu=INR%26tn=${encodeURIComponent(`INV-${invNum}`)}`
    : '';

  const css = `
    * { box-sizing: border-box; }
    body { font-family: Arial, "Helvetica Neue", Helvetica, sans-serif; font-size: 11px; line-height: 1.35; color: #000; margin: 0; padding: 15px; background: #fff; }
    .tally-wrap { max-width: 820px; margin: auto; background: #fff; border: 1.5px solid #000; }
    .tally-header { text-align: center; border-bottom: 1.5px solid #000; padding: 4px 10px; position: relative; }
    .tally-title { font-size: 15px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px; }
    .tally-subtitle { font-size: 9px; font-weight: bold; position: absolute; right: 10px; top: 6px; }
    .tally-grid { display: grid; grid-template-columns: 52% 48%; border-bottom: 1px solid #000; }
    .border-r { border-right: 1px solid #000; }
    .border-b { border-bottom: 1px solid #000; }
    .p-6 { padding: 6px 8px; }
    .meta-table { width: 100%; border-collapse: collapse; font-size: 10.5px; height: 100%; }
    .meta-table td { padding: 2.5px 4px; vertical-align: top; border-bottom: 1px solid #000; }
    .meta-table tr:last-child td { border-bottom: none; }
    .meta-table .meta-cell { border-right: 1px solid #000; width: 50%; }
    .items-table { width: 100%; border-collapse: collapse; font-size: 10.5px; border-left: 1px solid #000; border-right: 1px solid #000; border-bottom: 1.5px solid #000; }
    .items-table th { background: #f2f2f2; border-top: 1.5px solid #000; border-bottom: 1.5px solid #000; padding: 5px 4px; font-weight: bold; }
    .items-table td { padding: 4px 5px; vertical-align: middle; }
    .items-table .item-row td { border-bottom: 1px solid #888; }
    .tc { text-align: center; } .tr { text-align: right; } .tl { text-align: left; } .font-bold { font-weight: bold; }
    .tot-row td { border-top: 1.5px solid #000; border-bottom: 1.5px solid #000; font-weight: bold; padding: 6px 4px; background: #fafafa; }
    .bottom-section { display: grid; grid-template-columns: 55% 45%; border-bottom: 1.5px solid #000; }
    .tax-words-box { padding: 6px 8px; font-size: 10.5px; border-right: 1px solid #000; display: flex; flex-direction: column; justify-content: space-between; }
    .bank-box { margin-top: 6px; padding-top: 4px; border-top: 1px dashed #000; font-size: 10px; }
    .sig-section { display: grid; grid-template-columns: 55% 45%; }
    .decl-box { padding: 6px 8px; font-size: 9.5px; border-right: 1px solid #000; }
    .signatory-box { padding: 6px 8px; text-align: right; display: flex; flex-direction: column; justify-content: space-between; min-height: 85px; }
    .computer-note { text-align: center; font-size: 9px; padding: 3px; font-weight: bold; background: #fafafa; }
    @media print { @page { size: A4 portrait; margin: 8mm; } body { padding: 0; } }`;

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(docTitle)} - ${esc(invNum)}</title><style>${css}</style></head>
  <body><div class="tally-wrap">
    <div class="tally-header"><div class="tally-title">${esc(docTitle)}</div><div class="tally-subtitle">(ORIGINAL FOR RECIPIENT)</div></div>
    <div class="tally-grid">
      <div class="border-r" style="display:flex;flex-direction:column;justify-content:space-between;">
        <div class="p-6">
          <div style="font-size:12.5px;font-weight:bold;line-height:1.2;margin-bottom:2px;">Billed By: ${esc(branchName)}</div>
          <div><b>Address:</b> ${esc(branchAddress)}</div>
          <div><b>City:</b> ${esc(branchCity)}, ${esc(branchState)}</div>
          <div><b>State Name:</b> ${esc(branchState)}, <b>Code:</b> ${esc(branchStateCode)}</div>
          <div><b>PAN/GST:</b> ${branchPan ? `${esc(branchPan)} / ` : ''}<span class="font-bold">${esc(branchGstin || 'N/A')}</span></div>
          <div><b>Phone:</b> ${esc(branchMobile || '')}${branchEmail ? ` | <b>Email:</b> ${esc(branchEmail)}` : ''}</div>
        </div>
        <div class="p-6" style="border-top:1px solid #000;">
          <div class="font-bold" style="text-decoration:underline;margin-bottom:2px;">Bill To: ${esc(clientName)}</div>
          <div><b>Address:</b> ${esc(clientAddress)}</div>
          <div><b>City:</b> ${clientCity ? `${esc(clientCity)}, ` : ''}${esc(clientState)}</div>
          <div><b>State Name:</b> ${esc(clientState || 'N/A')}, <b>Code:</b> ${esc(clientGstCode || '—')}</div>
          <div><b>GST:</b> <span class="font-bold">${esc(clientGstin)}</span></div>
          ${clientMobile ? `<div><b>Mobile:</b> ${esc(clientMobile)}</div>` : ''}
        </div>
      </div>
      <div>
        <table class="meta-table">
          <tr><td class="meta-cell"><b>Invoice No.</b><br><span class="font-bold" style="font-size:11px;">${esc(invNum)}</span></td><td><b>Invoice Date:</b><br><span class="font-bold">${esc(invDate)}</span></td></tr>
          <tr><td class="meta-cell"><b>Delivery Note</b><br>—</td><td><b>Mode/Terms of Payment</b><br>Credit / On Receipt</td></tr>
          <tr><td class="meta-cell"><b>Supplier's Ref.</b><br>—</td><td><b>Other Reference(s)</b><br>—</td></tr>
          <tr><td class="meta-cell"><b>Buyer's Order No.</b><br>—</td><td><b>Dated</b><br>—</td></tr>
          <tr><td class="meta-cell"><b>Despatch Doc No.</b><br>SAC Code 996812</td><td><b>Delivery Note Date</b><br>—</td></tr>
          <tr><td class="meta-cell"><b>Despatched through</b><br>Courier Services</td><td><b>Destination</b><br>${esc(clientCity || 'Various')}</td></tr>
        </table>
      </div>
    </div>
    <table class="items-table">
      <thead><tr>
        <th class="tc border-r" style="width:28px;">Sr</th><th class="tl border-r" style="width:80px;">Date</th>
        <th class="tl border-r">AWB: Carrier</th><th class="tc border-r" style="width:45px;">Mode</th>
        <th class="tc border-r" style="width:45px;">Pcs</th><th class="tl border-r" style="width:170px;">Destination</th>
        <th class="tr border-r" style="width:65px;">Chg.Wt</th><th class="tr" style="width:80px;">Fright</th>
      </tr></thead>
      <tbody>${rows}
        <tr class="tot-row">
          <td colspan="4" class="tr border-r font-bold">Totals</td>
          <td class="tc border-r font-bold">${t.piecs}</td><td class="border-r"></td>
          <td class="tr border-r font-bold">${t.chgWt.toFixed(2)}</td>
          <td class="tr font-bold">&#8377;${t.fright.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>
    <div class="bottom-section">
      <div class="tax-words-box">
        <div><div><b>Amount Chargeable (in words):</b></div>
        <div class="font-bold" style="font-size:11px;margin-top:2px;">INR Indian Rupees ${esc(numToWords(Math.round(grandTotal)))} Only</div></div>
        <div class="bank-box"><div style="display:flex;justify-content:space-between;align-items:flex-start;">
          <div>
            <div class="font-bold">Company's Bank Details:</div>
            <div>Bank Name: <b>${esc(branchBank)}</b></div>
            ${branchAccNo ? `<div>A/c No.: <b>${esc(branchAccNo)}</b></div>` : ''}
            ${branchIfsc ? `<div>Branch &amp; IFS Code: <b>${esc(branchIfsc)}</b></div>` : ''}
            ${branchUpi ? `<div>UPI ID: <b>${esc(branchUpi)}</b></div>` : ''}
          </div>
          ${qrUrl ? `<div><img src="${qrUrl}" style="width:68px;height:68px;border:1px solid #999;"></div>` : ''}
        </div></div>
      </div>
      <div style="padding:6px 8px;font-size:10px;">
        <table style="width:100%;border-collapse:collapse;font-size:10px;">
          <tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">Freight Amount:</td><td class="tr font-bold">&#8377;${t.fright.toFixed(2)}</td></tr>
          ${t.fuel > 0 ? `<tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">Fuel Charge:</td><td class="tr">&#8377;${t.fuel.toFixed(2)}</td></tr>` : ''}
          ${t.cod > 0 ? `<tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">COD Charge:</td><td class="tr">&#8377;${t.cod.toFixed(2)}</td></tr>` : ''}
          ${t.topay > 0 ? `<tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">Topay Charge:</td><td class="tr">&#8377;${t.topay.toFixed(2)}</td></tr>` : ''}
          ${t.fov > 0 ? `<tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">Insurance:</td><td class="tr">&#8377;${t.fov.toFixed(2)}</td></tr>` : ''}
          ${t.eway > 0 ? `<tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">Eway Handle:</td><td class="tr">&#8377;${t.eway.toFixed(2)}</td></tr>` : ''}
          ${t.awb > 0 ? `<tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">AWB Charges:</td><td class="tr">&#8377;${t.awb.toFixed(2)}</td></tr>` : ''}
          ${t.pack > 0 ? `<tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">Packaging:</td><td class="tr">&#8377;${t.pack.toFixed(2)}</td></tr>` : ''}
          ${t.dev > 0 ? `<tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">Development:</td><td class="tr">&#8377;${t.dev.toFixed(2)}</td></tr>` : ''}
          <tr style="border-bottom:1.5px solid #000;font-weight:bold;"><td style="padding:2.5px 0;">Taxable Amount:</td><td class="tr">&#8377;${t.taxable.toFixed(2)}</td></tr>
          ${tax.cgst > 0 ? `<tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">Add: Central Tax (CGST):</td><td class="tr">&#8377;${tax.cgst.toFixed(2)}</td></tr>` : ''}
          ${tax.sgst > 0 ? `<tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">Add: State Tax (SGST):</td><td class="tr">&#8377;${tax.sgst.toFixed(2)}</td></tr>` : ''}
          ${tax.igst > 0 ? `<tr style="border-bottom:1px solid #ddd;"><td style="padding:2px 0;">Add: Integrated Tax (IGST):</td><td class="tr">&#8377;${tax.igst.toFixed(2)}</td></tr>` : ''}
          <tr style="font-weight:bold;font-size:11px;background:#fafafa;"><td style="padding:4px 0;border-top:1.5px solid #000;">Total Amount:</td><td class="tr" style="border-top:1.5px solid #000;">&#8377;${grandTotal.toFixed(2)}</td></tr>
        </table>
      </div>
    </div>
    <div class="sig-section">
      <div class="decl-box">
        <div class="font-bold" style="text-decoration:underline;">Terms &amp; Conditions:</div>
        <ol style="margin:3px 0 0 0;padding-left:16px;font-size:9px;">
          <li>All disputes subject to ${esc(branchCity)} Jurisdiction.</li>
          <li>Payment due on receipt.</li>
          <li>Computer-generated bill; no signature required.</li>
          <li>Dev. charges of 5% waived if paid within 10 days.</li>
          <li>Bill For SAC Code 996812 (Courier Services).</li>
        </ol>
      </div>
      <div class="signatory-box">
        <div style="font-size:10px;">for <b>${esc(branchName)}</b></div>
        <div class="font-bold" style="font-size:10.5px;">Authorised Signatory</div>
      </div>
    </div>
    <div class="computer-note border-b" style="border-top:1px solid #000;">SUBJECT TO ${esc(branchCity.toUpperCase())} JURISDICTION · This is a Computer Generated Invoice</div>
  </div></body></html>`;
}

export function buildShipmentsPdfHtml(inv, rawShipments, b2b = {}) {
  const shipments = sortShipments(rawShipments);
  const clientName = b2b?.B2B_NAME || inv.client_name || inv.code || 'Customer';
  const invNum = inv.inv_number || inv.invoice_id || 'N/A';
  const invDate = inv.date ? fmtDate(inv.date) : 'N/A';
  const t = computeTotals(shipments);
  const totalTaxable = t.taxable || (t.fright + t.fuel + t.cod + t.topay + t.fov + t.eway + t.awb + t.pack + t.dev);
  const rows = shipments.map((s, i) => `
    <tr class="item-row">
      <td class="tc border-r">${i + 1}</td>
      <td class="border-r">${esc(fmtDate(s.ORDER_DATE))}</td>
      <td class="border-r font-bold">${esc(s.AWB_NUMBER || 'N/A')}${s.CARRIER ? `: ${esc(s.CARRIER)}` : ''}</td>
      <td class="tc border-r">${esc(s.MODE || 'N/A')}</td>
      <td class="tc border-r">${String(s.PIECS || 1).padStart(2, '0')}</td>
      <td class="border-r">${esc(s.DEST_PINCODE || '')}: ${esc(s.DEST_CITY || 'N/A')}</td>
      <td class="tr border-r">${(+s.CHG_WT || 0).toFixed(2)}</td>
      <td class="tr">&#8377;${(+s.FRIGHT || 0).toFixed(2)}</td>
    </tr>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Shipments-${esc(invNum)}</title>
  <style>*{box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:11px;color:#000;margin:0;padding:12px}
  .list-wrap{max-width:820px;margin:auto;border:1.5px solid #000}.list-header{padding:8px 10px;border-bottom:1.5px solid #000;background:#fafafa}
  .list-title{font-size:13px;font-weight:bold;text-transform:uppercase}.list-meta{font-size:10.5px;margin-top:2px}
  .border-r{border-right:1px solid #000}.items-table{width:100%;border-collapse:collapse;font-size:10.5px}
  .items-table th{background:#f2f2f2;border-bottom:1.5px solid #000;padding:5px 4px;font-weight:bold}
  .items-table td{padding:4px 5px}.items-table .item-row td{border-bottom:1px solid #888}
  .tc{text-align:center}.tr{text-align:right}.tl{text-align:left}.font-bold{font-weight:bold}
  .tot-row td{border-top:1.5px solid #000;border-bottom:1.5px solid #000;font-weight:bold;padding:6px 4px;background:#fafafa}</style></head>
  <body><div class="list-wrap">
    <div class="list-header"><div class="list-title">Shipment Listing / Annexure</div>
    <div class="list-meta"><b>Invoice:</b> ${esc(invNum)} | <b>Client:</b> ${esc(clientName)} | <b>Date:</b> ${esc(invDate)}</div></div>
    <table class="items-table"><thead><tr>
      <th class="tc border-r" style="width:28px;">Sr</th><th class="tl border-r" style="width:80px;">Date</th>
      <th class="tl border-r">AWB: Carrier</th><th class="tc border-r" style="width:45px;">Mode</th>
      <th class="tc border-r" style="width:45px;">Pcs</th><th class="tl border-r" style="width:170px;">Destination</th>
      <th class="tr border-r" style="width:65px;">Chg.Wt</th><th class="tr" style="width:80px;">Fright</th>
    </tr></thead><tbody>${rows}
      <tr class="tot-row"><td colspan="4" class="tr border-r">Totals (${shipments.length} items)</td>
      <td class="tc border-r">${t.piecs}</td><td class="border-r"></td>
      <td class="tr border-r">${t.chgWt.toFixed(2)}</td><td class="tr">&#8377;${t.fright.toFixed(2)}</td></tr>
    </tbody></table>
    <div style="padding:8px 10px;border-top:1.5px solid #000;font-size:10px;display:flex;justify-content:space-between;">
      <div><b>Total Shipments:</b> ${shipments.length} | <b>Total Pieces:</b> ${t.piecs} | <b>Charged Wt:</b> ${t.chgWt.toFixed(2)} kg</div>
      <div><b>Taxable Amount (Excl. GST): &#8377;${totalTaxable.toFixed(2)}</b></div>
    </div>
  </div></body></html>`;
}

export function buildXlsContent(inv, rawShipments, b2b = {}, branch = {}) {
  const shipments = sortShipments(rawShipments);
  const clientName = b2b?.B2B_NAME || inv.client_name || inv.code || 'Customer';
  const clientGstin = b2b?.GSTIN || b2b?.ID_GST_PAN_ADHAR || 'Unregistered';
  const invNum = inv.inv_number || inv.invoice_id || 'N/A';
  const invDate = inv.date ? fmtDate(inv.date) : 'N/A';
  const branchName = branch?.BRANCH_NAME || inv.branch || 'POST4EX LOGISTICS';
  const t = computeTotals(shipments);
  const tax = normalizeInvoiceTax(b2b, branch, invNum, t.cgst, t.sgst, t.igst);
  const grandTotal = Number(inv.total || t.total || 0);
  const rowsHtml = shipments.map((s, i) => `<tr>
    <td style="text-align:center;">${i + 1}</td><td>${esc(fmtDate(s.ORDER_DATE))}</td>
    <td style="mso-number-format:'\\@';font-weight:bold;">${esc(s.AWB_NUMBER || '')}</td>
    <td>${esc(s.CARRIER || '')}</td><td style="text-align:center;">${esc(s.MODE || '')}</td>
    <td>${esc(s.CONSIGNEE || '')}</td><td>${esc(s.DEST_CITY || '')}</td>
    <td style="mso-number-format:'\\@';text-align:center;">${esc(s.DEST_PINCODE || '')}</td>
    <td style="text-align:center;">${s.PIECS || 1}</td>
    <td style="text-align:right;">${(+s.WEIGHT || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.CHG_WT || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.FRIGHT || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.FUEL_CHG || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.COD_CHG || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.TOPAY_CHG || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.FOV_CHG || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.EWAY_CHG || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.AWB_CHG || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.PACK_CHG || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.DEV_CHG || 0).toFixed(2)}</td>
    <td style="text-align:right;font-weight:bold;">${(+s.TAXABLE || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.CGST || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.SGST || 0).toFixed(2)}</td>
    <td style="text-align:right;">${(+s.IGST || 0).toFixed(2)}</td>
    <td style="text-align:right;font-weight:bold;background:#fafafa;">${(+s.TOTAL || 0).toFixed(2)}</td>
  </tr>`).join('');
  const safeFile = `${clientName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${String(invNum).replace(/[^a-zA-Z0-9_-]/g, '_')}.xls`;
  const content = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
  <head><meta http-equiv="content-type" content="application/vnd.ms-excel; charset=UTF-8"/>
  <style>table{border-collapse:collapse;width:100%;font-family:Calibri,Arial,sans-serif;font-size:10pt}
  th{background-color:#1e3a8a;color:#fff;font-weight:bold;border:0.5pt solid #93c5fd;padding:6px;text-align:center}
  td{border:0.5pt solid #cbd5e1;padding:4px 6px}.title-row{font-size:13pt;font-weight:bold;text-align:center;background:#e2e8f0}
  .meta-lbl{font-weight:bold;background:#f8fafc}.total-row td{background:#f1f5f9;font-weight:bold;border-top:1.5pt solid #1e3a8a}</style></head>
  <body><table>
    <tr><td colspan="25" class="title-row">${esc(branchName)} — ${((b2b?.GST_INC === 'N') || String(invNum).toUpperCase().startsWith('BOS-')) ? 'BILL OF SUPPLY ANNEXURE' : 'TAX INVOICE ANNEXURE'}</td></tr>
    <tr><td colspan="4" class="meta-lbl">Invoice Number:</td><td colspan="8">${esc(invNum)}</td><td colspan="4" class="meta-lbl">Invoice Date:</td><td colspan="9">${esc(invDate)}</td></tr>
    <tr><td colspan="4" class="meta-lbl">Billed To Client:</td><td colspan="8">${esc(clientName)} (GSTIN: ${esc(clientGstin)})</td><td colspan="4" class="meta-lbl">Batch Reference:</td><td colspan="9">${esc(inv.invoice_id || '—')}</td></tr>
    <thead><tr><th>#</th><th>Date</th><th>AWB Number</th><th>Carrier</th><th>Mode</th><th>Consignee</th><th>Destination</th><th>Pincode</th><th>Pcs</th><th>Act.Wt</th><th>Chg.Wt</th><th>Freight</th><th>Fuel</th><th>COD</th><th>ToPay</th><th>Insurance</th><th>E-Way</th><th>AWB</th><th>Pack</th><th>Dev</th><th>Taxable</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Total</th></tr></thead>
    <tbody>${rowsHtml}
      <tr class="total-row"><td colspan="8" style="text-align:right;">TOTALS (${shipments.length}):</td><td style="text-align:center;">${t.piecs}</td><td></td>
      <td style="text-align:right;">${t.chgWt.toFixed(2)}</td><td style="text-align:right;">${t.fright.toFixed(2)}</td>
      <td style="text-align:right;">${t.fuel.toFixed(2)}</td><td style="text-align:right;">${t.cod.toFixed(2)}</td>
      <td style="text-align:right;">${t.topay.toFixed(2)}</td><td style="text-align:right;">${t.fov.toFixed(2)}</td>
      <td style="text-align:right;">${t.eway.toFixed(2)}</td><td style="text-align:right;">${t.awb.toFixed(2)}</td>
      <td style="text-align:right;">${t.pack.toFixed(2)}</td><td style="text-align:right;">${t.dev.toFixed(2)}</td>
      <td style="text-align:right;">${t.taxable.toFixed(2)}</td><td style="text-align:right;">${tax.cgst.toFixed(2)}</td>
      <td style="text-align:right;">${tax.sgst.toFixed(2)}</td><td style="text-align:right;">${tax.igst.toFixed(2)}</td>
      <td style="text-align:right;">${grandTotal.toFixed(2)}</td></tr>
    </tbody></table></body></html>`;
  return { content, fileName: safeFile };
}

export function buildCsvContent(inv, rawShipments, b2b = {}) {
  const shipments = sortShipments(rawShipments);
  const clientName = b2b?.B2B_NAME || inv.client_name || inv.code || 'Customer';
  const invNum = inv.inv_number || inv.invoice_id || 'N/A';
  const headers = [
    'Sr No', 'Booking Date', 'AWB Number', 'Carrier', 'Mode', 'Client', 'Consignee',
    'Destination City', 'Destination Pincode', 'Pieces', 'Actual Weight (kg)', 'Charged Weight (kg)',
    'Freight (INR)', 'Fuel Surcharge', 'COD Charges', 'ToPay Charges', 'Insurance (FOV)',
    'EWay Bill', 'AWB Charges', 'Packaging', 'Development Charges', 'Taxable Amount',
    'CGST', 'SGST', 'IGST', 'Total Amount', 'Invoice Number', 'Batch ID',
  ];
  const escCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const rows = shipments.map((s, i) => [
    i + 1, fmtDate(s.ORDER_DATE), s.AWB_NUMBER || '', s.CARRIER || '', s.MODE || '',
    clientName, s.CONSIGNEE || '', s.DEST_CITY || '', s.DEST_PINCODE || '', s.PIECS || 1,
    (+s.WEIGHT || 0).toFixed(2), (+s.CHG_WT || 0).toFixed(2), (+s.FRIGHT || 0).toFixed(2),
    (+s.FUEL_CHG || 0).toFixed(2), (+s.COD_CHG || 0).toFixed(2), (+s.TOPAY_CHG || 0).toFixed(2),
    (+s.FOV_CHG || 0).toFixed(2), (+s.EWAY_CHG || 0).toFixed(2), (+s.AWB_CHG || 0).toFixed(2),
    (+s.PACK_CHG || 0).toFixed(2), (+s.DEV_CHG || 0).toFixed(2), (+s.TAXABLE || 0).toFixed(2),
    (+s.CGST || 0).toFixed(2), (+s.SGST || 0).toFixed(2), (+s.IGST || 0).toFixed(2),
    (+s.TOTAL || 0).toFixed(2), inv.inv_number || '', inv.invoice_id || s.INVOICE_ID || '',
  ].map(escCsv).join(','));
  const t = computeTotals(shipments);
  const totalRow = [
    'TOTAL', '', '', '', '', '', '', '', '', t.piecs, '', t.chgWt.toFixed(2), t.fright.toFixed(2),
    '', '', '', '', '', '', '', '', t.taxable.toFixed(2), '', '', '',
    Number(inv.total || t.total || 0).toFixed(2), inv.inv_number || '', '',
  ].map(escCsv).join(',');
  const content = `\uFEFF${[headers.map(escCsv).join(','), ...rows, totalRow].join('\r\n')}`;
  const fileName = `${clientName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${String(invNum).replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
  return { content, fileName };
}

export function buildJsonContent(inv, rawShipments, b2b = {}, branch = {}) {
  const shipments = sortShipments(rawShipments);
  const invNum = inv.inv_number || inv.invoice_id || 'Invoice';
  const clientName = b2b?.B2B_NAME || inv.client_name || inv.code || 'Customer';
  const payload = {
    invoice: {
      invoice_number: inv.inv_number || null,
      invoice_id: inv.invoice_id || null,
      invoice_date: inv.date ? fmtDate(inv.date) : null,
      client_code: inv.code,
      client_name: clientName,
      branch: branch?.BRANCH_NAME || inv.branch || null,
      grand_total: inv.total || 0,
      shipments_count: shipments.length,
    },
    branch: branch || {},
    client: b2b || {},
    shipments,
  };
  const fileName = `${clientName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${String(invNum).replace(/[^a-zA-Z0-9_-]/g, '_')}.json`;
  return { content: JSON.stringify(payload, null, 2), fileName };
}

export async function printBillingHtml(title, html) {
  if (Platform.OS === 'web') {
    docgen.openDocInNewTab(title, html);
  } else {
    await Print.printAsync({ html });
  }
}

export async function saveAndShareFile(content, fileName, mimeType) {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 800);
    return;
  }
  const dest = new FSFile(Paths.cache, fileName);
  if (dest.exists) dest.delete();
  await dest.write(content);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(dest.uri, { mimeType, dialogTitle: fileName });
  } else {
    await Share.share({ message: content, title: fileName });
  }
}

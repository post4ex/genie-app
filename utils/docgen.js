// ============================================================================
// utils/docgen.js — Document Builder Utility
// ============================================================================
import { fmtDate } from './formatIST.js';
import { bundleHtmlAsPdf } from './pdf';

// ---- Runtime context (the web used bare globals; the app injects these) ----
let modesDataMap = new Map();
let branchDataMap = new Map();
let b2b2cDataMap = new Map();
let productDataMap = new Map();
let multiboxDataMap = new Map();
let allOrders = [];
let currentSelectedRef = '';
let _labelLayout = '4up-portrait';

export function setDocgenContext(ctx = {}) {
  if (ctx.modesDataMap) modesDataMap = ctx.modesDataMap;
  if (ctx.branchDataMap) branchDataMap = ctx.branchDataMap;
  if (ctx.b2b2cDataMap) b2b2cDataMap = ctx.b2b2cDataMap;
  if (ctx.productDataMap) productDataMap = ctx.productDataMap;
  if (ctx.multiboxDataMap) multiboxDataMap = ctx.multiboxDataMap;
  if (ctx.allOrders) allOrders = ctx.allOrders;
  if (ctx.currentSelectedRef !== undefined) currentSelectedRef = ctx.currentSelectedRef;
  if (ctx.labelLayout) _labelLayout = ctx.labelLayout;
}

function _getLabelLayout() {
  try { return (typeof window !== 'undefined' && window._labelLayout) || _labelLayout; }
  catch (_) { return _labelLayout; }
}

function getJsBarcodeSrc() {
    const scripts = document.querySelectorAll('script[src]');
    for (const s of scripts) {
        if (s.src.includes('docgen.js')) {
            return new URL('/utils/JsBarcode.all.min.js', s.src).href;
        }
    }
    return window.location.origin + '/utils/JsBarcode.all.min.js';
}


function formatCarrierName(carrier) {
    return (carrier || 'CARRIER').toUpperCase();
}

// --- SHARED STYLES ---
function getLabelStyles() {
    return `<style>
        .label-wrapper { border:1px solid #000; width:100%; max-width:42rem; margin:0 auto; font-family:Arial,sans-serif; background:#fff; color:#000; font-size:12px; line-height:1.4; display:flex; flex-direction:column; }
        .label-row { display:flex; border-bottom:1px solid #000; }
        .label-row:last-child { border-bottom:none; }
        .label-cell { padding:6px 8px; border-right:1px solid #000; width:100%; box-sizing:border-box; }
        .label-cell:last-child { border-right:none; }
        .flex-1{flex:1;} .flex-2{flex:2;} .flex-3{flex:3;}
        .w-1-3{width:33.33%;} .w-2-3{width:66.66%;} .w-1-2{width:50%;}
        .text-center{text-align:center;} .text-right{text-align:right;} .font-bold{font-weight:bold;}
        .font-xxl{font-size:28px;font-weight:bold;line-height:1.2;}
        .label-header-sm{font-size:10px;font-weight:bold;text-transform:uppercase;margin-bottom:2px;}
        .label-logo{font-size:24px;font-weight:bold;text-transform:uppercase;}
        .barcode-container{text-align:center;padding:4px 20px;}
        .barcode-container svg{width:100%;height:auto;}
        .barcode-number{font-size:20px;font-weight:bold;text-align:center;letter-spacing:2px;margin-top:2px;}
        .consignee-details{line-height:1.4;font-size:12px;overflow-wrap:break-word;}
        .consignee-details strong{font-size:13px;}
        .label-table{width:100%;border-collapse:collapse;font-size:12px;}
        .label-table th,.label-table td{border-top:1px solid #000;border-right:1px solid #000;padding:6px 8px;text-align:left;}
        .label-table th:last-child,.label-table td:last-child{border-right:none;}
        .label-table th{font-weight:bold;background-color:#f4f4f4;}
        @media print{.label-wrapper{margin:0!important;box-shadow:none!important;align-self:flex-start!important;}}
    </style>`;
}

function getReceiptStyles() {
    return `<style>
        .receipt-wrapper{border:1px solid #333;width:100%;max-width:48rem;margin:0 auto;font-family:Arial,sans-serif;background:#fff;color:#000;font-size:11px;line-height:1.4;box-sizing:border-box;}
        .receipt-header{display:flex;justify-content:space-between;align-items:center;padding:0.5rem 1rem;border-bottom:2px solid #000;}
        .receipt-logo{font-size:24px;font-weight:bold;text-transform:uppercase;}
        .receipt-copy-type{font-size:16px;font-weight:bold;text-align:right;}
        .receipt-meta{display:grid;grid-template-columns:1fr 1fr 1fr;border-bottom:1px solid #333;}
        .receipt-meta-cell{padding:0.5rem 1rem;border-right:1px solid #333;border-top:1px solid #333;}
        .receipt-meta-cell:nth-child(3n){border-right:none;}
        .receipt-meta-cell:nth-child(1),.receipt-meta-cell:nth-child(2){border-top:none;}
        .receipt-meta-cell:last-child{border-right:none;}
        .receipt-meta-cell strong{font-size:13px;}
        .receipt-barcode-container{text-align:center;padding:5px;height:100%;display:flex;align-items:center;justify-content:center;}
        .receipt-barcode-container svg{width:100%;max-width:200px;height:auto;}
        .receipt-party{display:flex;border-bottom:2px solid #000;}
        .receipt-party-cell{width:50%;padding:0.75rem 1rem;border-right:1px solid #333;}
        .receipt-party-cell:last-child{border-right:none;}
        .receipt-party-cell .label{font-size:10px;font-weight:bold;text-transform:uppercase;color:#555;}
        .receipt-party-cell .name{font-size:14px;font-weight:bold;margin-bottom:0.25rem;}
        .receipt-details{display:flex;border-bottom:1px solid #333;}
        .receipt-details-cell{padding:0.5rem 1rem;border-right:1px solid #333;text-align:center;}
        .receipt-details-cell:last-child{border-right:none;}
        .receipt-details-cell .label{font-size:10px;font-weight:bold;text-transform:uppercase;color:#555;display:block;}
        .receipt-details-cell .value{font-size:13px;font-weight:bold;}
        .receipt-table{width:100%;border-collapse:collapse;}
        .receipt-table-header{font-weight:bold;background-color:#f0f0f0;font-size:10px;text-transform:uppercase;}
        .receipt-table-cell{border-bottom:1px solid #ccc;padding:0.5rem 0.75rem;border-right:1px solid #ccc;font-size:10px;}
        .receipt-table-cell:last-child{border-right:none;}
        .text-right{text-align:right;}
        .receipt-terms-row{display:flex;border-top:2px solid #000;border-bottom:2px solid #000;}
        .receipt-terms-cell{width:25%;padding:0.5rem 0.75rem;border-right:1px solid #333;text-align:center;display:flex;align-items:center;justify-content:center;flex-direction:column;}
        .receipt-terms-cell .label{font-size:10px;color:#555;}
        .receipt-qr-cell{width:75%;padding:0.5rem 0.75rem;font-size:6px;line-height:1.5;color:#333;overflow-y:hidden;max-height:120px;border-left:1px solid #ccc;}
        .sign-box{height:50px;}
        @media print{.receipt-wrapper{margin:0!important;box-shadow:none!important;width:100%!important;max-width:100%!important;box-sizing:border-box!important;}}
    </style>`;
}

function _esc(str) {
    return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Static Code-128-B renderer. Printed/native HTML cannot rely on a browser
// script load, so every document gets real bars in its initial SVG markup.
const CODE128_PATTERNS = ["11011001100","11001101100","11001100110","10010011000","10010001100","10001001100","10011001000","10011000100","10001100100","11001001000","11001000100","11000100100","10110011100","10011011100","10011001110","10111001100","10011101100","10011100110","11001110010","11001011100","11001001110","11011100100","11001110100","11101101110","11101001100","11100101100","11100100110","11101100100","11100110100","11100110010","11011011000","11011000110","11000110110","10100011000","10001011000","10001000110","10110001000","10001101000","10001100010","11010001000","11000101000","11000100010","10110111000","10110001110","10001101110","10111011000","10111000110","10001110110","11101110110","11010001110","11000101110","11011101000","11011100010","11011101110","11101011000","11101000110","11100010110","11101101000","11101100010","11100011010","11101111010","11001000010","11110001010","10100110000","10100001100","10010110000","10010000110","10000101100","10000100110","10110010000","10110000100","10011010000","10011000010","10000110100","10000110010","11000010010","11001010000","11110111010","11000010100","10001111010","10100111100","10010111100","10010011110","10111100100","10011110100","10011110010","11110100100","11110010100","11110010010","11011011110","11011110110","11110110110","10101111000","10100011110","10001011110","10111101000","10111100010","11110101000","11110100010","10111011110","10111101110","11101011110","11110101110","11010000100","11010010000","11010011100","1100011101011"];

function buildCode128Svg(value, id = 'awb-barcode') {
    const text = String(value || '').trim();
    if (!text) return '';
    const codes = [];
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i) - 32;
        if (code < 0 || code > 94) return `<div class="barcode-number">${_esc(text)}</div>`;
        codes.push(code);
    }
    let checksum = 104;
    codes.forEach((code, index) => { checksum += code * (index + 1); });
    const pattern = [CODE128_PATTERNS[104], ...codes.map(code => CODE128_PATTERNS[code]), CODE128_PATTERNS[checksum % 103], CODE128_PATTERNS[106]].join('');
    const moduleWidth = 2;
    let x = 8;
    let bars = '';
    for (let i = 0; i < pattern.length; i++) {
        if (pattern[i] === '1') bars += `<rect x="${x}" y="2" width="${moduleWidth}" height="42" fill="#000"/>`;
        x += moduleWidth;
    }
    const width = x + 8;
    return `<div class="barcode-container" style="text-align:center;overflow:hidden;"><svg id="${id}" class="barcode-svg" viewBox="0 0 ${width} 58" preserveAspectRatio="none" role="img" aria-label="AWB ${_esc(text)}">${bars}<text x="${width / 2}" y="56" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" letter-spacing="1">${_esc(text)}</text></svg></div>`;
}

function buildLabel(order, cnor, cnee, products, multiboxItems, options = { type: 'preview' }) {
    const orderDate   = fmtDate(order.ORDER_DATE, 'date');
    const ref         = order.REFERENCE || 'N/A';
    const awb         = order.AWB_NUMBER || ref;
    const carrierName = order.CARRIER || 'CARRIER';
    const modeShort   = order.MODE || 'N/A';
    const modeRecord = modesDataMap.get(modeShort);
    const modeName = (typeof modeRecord === 'string' ? modeRecord : (modeRecord?.MODE || modeRecord?.NAME)) || modeShort;

    const cnorName    = _esc(cnor?.NAME || 'N/A');
    const cnorAddress = _esc(`${cnor?.ADDRESS||''}, ${cnor?.CITY||''}, ${cnor?.STATE||''} - ${cnor?.PINCODE||''}`);
    const cneeName    = _esc(cnee?.NAME || 'N/A');
    const cneeAddress = _esc(`${cnee?.ADDRESS||''}, ${cnee?.CITY||''}, ${cnee?.STATE||''}, ${cnee?.PINCODE||''}`);
    const cneeMobile  = _esc(cnee?.MOBILE || 'N/A');
    const cneePincode = _esc(cnee?.PINCODE || 'N/A');
    const cneeCity    = _esc(cnee?.CITY || 'N/A');

    let paymentMode = 'PREPAID', orderValue = 'N/A';
    const isCOD   = order.COD   === 'Y' || parseFloat(order.COD)   > 0;
    const isTopay  = order.TOPAY === 'Y' || order.TOPAY === 'Yes' || parseFloat(order.TOPAY_CHG) > 0;
    const codVal   = isCOD   ? parseFloat(order.VALUE || 0).toFixed(2) : null;
    const topayVal = isTopay ? parseFloat(order.TOTAL || 0).toFixed(2) : null;
    let paymentDisplay = '';
    if (codVal && topayVal) {
        paymentMode = 'TOPAY+COD';
        paymentDisplay = `<div style="font-size:16px;font-weight:bold;">TOPAY + COD</div><div style="font-size:13px;">${topayVal} + ${codVal} INR</div>`;
    } else if (codVal) {
        paymentMode = 'COD';
        paymentDisplay = `<div style="font-size:16px;font-weight:bold;">COD</div><div style="font-size:13px;">${codVal} INR</div>`;
    } else if (topayVal) {
        paymentMode = 'TO PAY';
        paymentDisplay = `<div style="font-size:16px;font-weight:bold;">TOPAY</div><div style="font-size:13px;">${topayVal} INR</div>`;
    } else {
        paymentMode = 'PREPAID';
        paymentDisplay = `<div style="font-size:16px;font-weight:bold;">PREPAID</div>`;
    }
    if (codVal) orderValue = codVal;
    else if (topayVal) orderValue = topayVal;

    const weight  = order.WEIGHT || '0.50';
    const pieces  = multiboxItems.length > 0 ? multiboxItems.length : (order.PIECS || 1);
    const productDesc = (products.length > 0 && products[0].PRODUCT) ? products[0].PRODUCT : 'N/A';

    let totalWeight = 0, totalChgWt = 0;
    if (multiboxItems.length > 0) {
        multiboxItems.forEach(b => { totalWeight += parseFloat(b.WEIGHT||0); totalChgWt += parseFloat(b.CHG_WT||0); });
    } else {
        totalWeight = parseFloat(weight); totalChgWt = totalWeight;
    }

    let summaryTableHtml = '', piecesDisplay = pieces;

    if (options.type === 'box') {
        const boxData = multiboxItems[options.index] || {};
        piecesDisplay = `Box ${options.index + 1} / ${pieces}`;
        const L = boxData.LENGTH||'N/A', B = boxData.BREADTH||'N/A', H = boxData.HIGHT||'N/A';
        const chgWt = boxData.CHG_WT ? parseFloat(boxData.CHG_WT).toFixed(2) : 'N/A';
        summaryTableHtml = `<table class="label-table"><thead><tr><th>BOX#</th><th>WEIGHT</th><th>L*B*H</th><th>CHG WT</th></tr></thead><tbody>
            <tr><td>${boxData.BOX_NUM||(options.index+1)}</td><td>${boxData.WEIGHT||'N/A'}</td><td>${L}*${B}*${H}</td><td>${chgWt}</td></tr>
        </tbody></table>`;

    } else if (options.type === 'summary') {
        piecesDisplay = `TOTAL PCS: ${pieces}`;
        summaryTableHtml = `<table class="label-table"><thead><tr><th class="text-center">Boxes</th><th class="text-center">Total Weight</th><th class="text-center">Total Chg Wt</th></tr></thead><tbody>
            <tr><td class="text-center">${pieces}</td><td class="text-center">${totalWeight.toFixed(2)}</td><td class="text-center">${totalChgWt.toFixed(2)}</td></tr>
        </tbody></table>`;

    } else {
        piecesDisplay = `PCS: ${pieces}`;
        if (multiboxItems.length > 0) {
            summaryTableHtml = `<table class="label-table"><thead><tr><th>BOX#</th><th>WEIGHT</th><th>L*B*H</th><th>CHG WT</th></tr></thead><tbody>`;
            multiboxItems.forEach((b, i) => {
                const L = b.LENGTH||'N/A', B = b.BREADTH||'N/A', H = b.HIGHT||'N/A';
                const chgWt = b.CHG_WT ? parseFloat(b.CHG_WT).toFixed(2) : 'N/A';
                summaryTableHtml += `<tr><td>${b.BOX_NUM||(i+1)}</td><td>${b.WEIGHT||'N/A'}</td><td>${L}*${B}*${H}</td><td>${chgWt}</td></tr>`;
            });
            summaryTableHtml += `<tr style="font-weight:bold;background:#f4f4f4;"><td>TOTALS</td><td>${totalWeight.toFixed(2)}</td><td>-</td><td>${totalChgWt.toFixed(2)}</td></tr></tbody></table>`;
        } else {
            summaryTableHtml = `<table class="label-table"><thead><tr><th>Order Value</th><th>Weight (KGs)</th><th>Dimension</th></tr></thead><tbody>
                <tr><td>${orderValue}</td><td>${weight}</td><td>N/A</td></tr>
            </tbody></table>`;
        }
    }

    let productTableHtml = `<table class="label-table" style="margin-top:-1px;"><thead><tr><th>PRODUCT</th><th>DOC#</th><th>EWAY</th><th>AMT</th></tr></thead><tbody>`;
    if (products.length > 0) {
        products.forEach(p => {
            productTableHtml += `<tr><td>${p.PRODUCT||'N/A'}</td><td>${p.DOC_NUMBER||'N/A'}</td><td>${p.EWAY_IF||'N/A'}</td><td>${p.AMOUNT||'N/A'}</td></tr>`;
        });
    } else {
        productTableHtml += `<tr><td>${productDesc}</td><td>N/A</td><td>N/A</td><td>N/A</td></tr>`;
    }
    productTableHtml += `</tbody></table>`;

    const barcodeId = `barcode-${options.type}-${options.index||0}`;

    return `<div class="label-wrapper">
        <div class="label-row">
            <div class="label-cell w-1-3" style="display:flex;align-items:center;justify-content:center;padding:4px;font-size:18px;font-weight:bold;text-transform:uppercase;letter-spacing:2px;">${formatCarrierName(carrierName)}</div>
            <div class="label-cell w-1-3">${paymentDisplay}</div>
            <div class="label-cell w-1-3"><div class="label-logo" style="font-size:20px;font-weight:bold;">${piecesDisplay}</div></div>
        </div>
        <div class="label-row">
            <div class="label-cell w-1-3" style="font-size:14px;font-weight:bold;">Date: ${orderDate}</div>
            <div class="label-cell w-1-3" style="font-size:14px;font-weight:bold;">Mode: ${modeName}</div>
            <div class="label-cell w-1-3" style="font-size:14px;font-weight:bold;">Ref: ${ref}</div>
        </div>
        <div class="label-row">
            <div class="label-cell">
                ${buildCode128Svg(awb, barcodeId)}
            </div>
        </div>
        <div class="label-row">
            <div class="label-cell w-1-2"><div class="label-header-sm">Destination Pincode</div><div class="font-xxl">${cneePincode}</div></div>
            <div class="label-cell w-1-2"><div class="label-header-sm">Destination</div><div class="font-xxl">${cneeCity}</div></div>
        </div>
        <div class="label-row" style="flex:1;min-height:0;">
            <div class="label-cell consignee-details" style="display:flex;flex-direction:column;justify-content:center;padding:6px 8px;">
                <div style="font-size:9px;font-weight:600;text-transform:uppercase;color:#555;margin-bottom:2px;">SHIP TO</div>
                <div style="font-size:22px;font-weight:900;line-height:1.1;word-break:break-word;">${cneeName}</div>
                <div style="font-size:13px;font-weight:600;margin-top:4px;line-height:1.3;">${cneeAddress}</div>
                <div style="font-size:13px;font-weight:700;margin-top:3px;">&#128222; ${cneeMobile}</div>
            </div>
        </div>
        <div class="label-row">
            <div class="label-cell" style="padding:0;">${summaryTableHtml}${productTableHtml}</div>
        </div>
        <div class="label-row" style="flex-shrink:0;">
            <div class="label-cell" style="font-size:9px;padding:3px 6px;">Return: <strong>${cnorName}</strong>, ${cnorAddress}</div>
        </div>
    </div>`;
}

// --- SHARED RECEIPT HTML BUILDER ---
function _buildReceiptHtml(order, cnor, cnee, products, copyType, branch) {
    const multiboxItems = multiboxDataMap.get(order.REFERENCE) || [];
    const orderDate   = fmtDate(order.ORDER_DATE, 'date');
    const ref         = order.REFERENCE || 'N/A';
    const awb         = order.AWB_NUMBER || ref;
    const carrierName = order.CARRIER || 'CARRIER';
    const modeRecord = modesDataMap.get(order.MODE);
    const modeName = (typeof modeRecord === 'string' ? modeRecord : (modeRecord?.MODE || modeRecord?.NAME)) || order.MODE || 'N/A';

    const cnorName    = _esc(cnor?.NAME || 'N/A');
    const cnorAddress = _esc(`${cnor?.ADDRESS||''}, ${cnor?.CITY||''}, ${cnor?.STATE||''} - ${cnor?.PINCODE||''}`);
    const cnorMobile  = _esc(cnor?.MOBILE || 'N/A');
    const cneeName    = _esc(cnee?.NAME || 'N/A');
    const cneeAddress = _esc(`${cnee?.ADDRESS||''}, ${cnee?.CITY||''}, ${cnee?.STATE||''}, ${cnee?.PINCODE||''}`);
    const cneeMobile  = _esc(cnee?.MOBILE || 'N/A');

    const hasCOD   = order.COD   === 'Y' || parseFloat(order.COD)   > 0;
    const hasTopay = order.TOPAY === 'Y' || order.TOPAY === 'Yes' || parseFloat(order.TOPAY_CHG) > 0;
    let paymentMode = 'PREPAID', totalAmt = 0;
    if (hasCOD && hasTopay)   paymentMode = 'TOPAY+COD';
    else if (hasCOD)          paymentMode = 'COD';
    else if (hasTopay)        paymentMode = 'TO PAY';

    const weight = parseFloat(order.WEIGHT || '0.50').toFixed(2);
    const pieces = multiboxItems.length > 0 ? multiboxItems.length : (order.PIECS || 1);

    let productTableHtml = '';
    if (products.length > 0) {
        products.forEach((p, i) => {
            const amt = parseFloat(p.AMOUNT || p.AMT || 0);
            totalAmt += amt;
            productTableHtml += `<tr class="receipt-table-row">
                <td class="receipt-table-cell">${i+1}</td>
                <td class="receipt-table-cell">${p.PRODUCT||'N/A'}</td>
                <td class="receipt-table-cell">${p.DOC_NUMBER||'N/A'}</td>
                <td class="receipt-table-cell">${p.EWAY_IF||'N/A'}</td>
                <td class="receipt-table-cell text-right">${amt.toFixed(2)}</td>
            </tr>`;
        });
    } else {
        productTableHtml = `<tr><td class="receipt-table-cell" colspan="5">No product details.</td></tr>`;
    }

    let multiboxTableHtml = '';
    if (multiboxItems.length > 0) {
        multiboxTableHtml = `<table class="receipt-table" style="border-top:2px solid #000;">
            <thead class="receipt-table-header"><tr>
                <th class="receipt-table-cell">BOX#</th>
                <th class="receipt-table-cell">WEIGHT (Kg)</th>
                <th class="receipt-table-cell">L*B*H (Cm)</th>
                <th class="receipt-table-cell text-right">CHG WT (Kg)</th>
            </tr></thead><tbody>`;
        multiboxItems.forEach((b, i) => {
            const L = b.LENGTH||'N/A', B = b.BREADTH||'N/A', H = b.HIGHT||'N/A';
            const wt = parseFloat(b.WEIGHT||0).toFixed(2);
            const chgWt = parseFloat(b.CHG_WT||0).toFixed(2);
            multiboxTableHtml += `<tr>
                <td class="receipt-table-cell">${b.BOX_NUM||(i+1)}</td>
                <td class="receipt-table-cell">${wt}</td>
                <td class="receipt-table-cell">${L}*${B}*${H}</td>
                <td class="receipt-table-cell text-right">${chgWt}</td>
            </tr>`;
        });
        multiboxTableHtml += `</tbody></table>`;
    }

    const disclaimer = `<div style="border-top:1px solid #ccc;padding:6px 12px;background:#fafafa;">
        <div style="font-size:8px;color:#555;line-height:1.4;">This document is for information purposes only and does not constitute a legal receipt, proof of delivery, or official record.</div>
    </div>`;
    const chargeFields = [
            { lbl: 'Freight',   key: 'FRIGHT' },
            { lbl: 'DEV',       key: 'DEV_CHG' },
            { lbl: 'Fuel',      key: 'FUEL_CHG' },
            { lbl: 'COD Chg',   key: 'COD_CHG' },
            { lbl: 'ToPay Chg', key: 'TOPAY_CHG' },
            { lbl: 'AWB',       key: 'AWB_CHG' },
            { lbl: 'E-Way',     key: 'EWAY_CHG' },
            { lbl: 'FOV',       key: 'FOV_CHG' },
            { lbl: 'Packing',   key: 'PACK_CHG' },
            { lbl: 'Taxable',   key: 'TAXABLE' },
            { lbl: 'CGST',      key: 'CGST' },
            { lbl: 'SGST',      key: 'SGST' },
            { lbl: 'IGST',      key: 'IGST' },
    ];
    const chargeCells = chargeFields
        .filter(f => parseFloat(order[f.key] || 0) > 0)
        .map(f => `<td style="border:1px solid #ccc;padding:5px 8px;text-align:center;">
            <div style="font-size:9px;font-weight:bold;text-transform:uppercase;color:#555;">${f.lbl}</div>
            <div style="font-size:12px;font-weight:bold;">${parseFloat(order[f.key]).toFixed(2)}</div>
        </td>`).join('');
    const branchUpi     = branch?.BRANCH_UPI      || '';
    const branchUpiName = branch?.BRANCH_UPI_NAME  || branch?.BRANCH_NAME || '';
    const total         = parseFloat(order.TOTAL || 0);
    const codAmt        = hasCOD ? parseFloat(order.VALUE || 0) : 0;

    // Charges visibility
    const showCharges =
        copyType === 'OFFICE COPY' ||
        (copyType === 'CLIENT COPY' && paymentMode === 'PREPAID') ||
        (copyType === 'POD COPY'    && (paymentMode === 'TO PAY' || paymentMode === 'TOPAY+COD'));

    // QR visibility + amount
    const showQR =
        (copyType === 'CLIENT COPY' && paymentMode === 'PREPAID') ||
        (copyType === 'POD COPY'    && paymentMode !== 'PREPAID');
    const qrAmt = (copyType === 'POD COPY' && paymentMode === 'COD') ? codAmt : total;

    const chargesHtml = showCharges ? `<div style="border-top:2px solid #000;">
        <table style="width:100%;border-collapse:collapse;">
            <tbody><tr>
                ${chargeCells}
                <td style="border:1px solid #ccc;padding:5px 8px;text-align:center;background:#f4f4f4;">
                    <div style="font-size:9px;font-weight:bold;text-transform:uppercase;color:#555;">TOTAL</div>
                    <div style="font-size:12px;font-weight:bold;">&#8377;${total.toFixed(2)}</div>
                </td>
            </tr></tbody>
        </table>
    </div>` : '';

    const qrUrl = branchUpi
        ? `https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=upi://pay?pa=${encodeURIComponent(branchUpi)}%26pn=${encodeURIComponent(branchUpiName)}%26am=${qrAmt.toFixed(2)}%26cu=INR%26tn=${encodeURIComponent(ref)}`
        : `https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encodeURIComponent(qrAmt.toFixed(2))}`;
    const qrCell = showQR ? `<div style="width:25%;padding:0.5rem;border-left:1px solid #333;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">
        <img src="${qrUrl}" style="width:80px;height:80px;" alt="QR">
        <div style="font-size:8px;color:#555;margin-top:3px;">&#8377;${qrAmt.toFixed(2)}</div>
    </div>` : '';
    const termsWidth = showQR ? 'width:50%;' : 'width:75%;';

    const footerHtml = copyType === 'CLIENT COPY' ? `
        <div class="receipt-terms-row">
            <div class="receipt-terms-cell">
                <span class="label">Admits to T&C</span>
                <div class="sign-box"></div>
                <span class="label">Consignor's Sign & Stamp</span>
            </div>
            <div class="receipt-qr-cell" style="${termsWidth}">
                <p style="text-align:left;margin:0;padding:0;">1. Consignor is fully responsible for restricted/prohibited items. 2. This is a Customer Copy, not a Tax Invoice. 3. This receipt means shipment has been handed over for shipping. 4. TAT may differ due to transport, air traffic or natural calamity. 5. Custom, Clearance and Penalty not paid here. 6. Higher Value shipments must be insured by shipper. 7. Freight refund not entertained for service failure due to strikes, floods, fire, accidents or natural calamities. 8. NO FRAGILE or Perishable items under Carrier's Risk. 9. This receipt has 30 days life from booking date. 10. Carrier's liabilities are specifically limited. 11. Carrier has the right to open consignment for inspection.</p>
            </div>
            ${qrCell}
        </div>${disclaimer}` : copyType === 'POD COPY' ? `
        <div class="receipt-terms-row">
            <div class="receipt-terms-cell">
                <span class="label">Received in Good Condition</span>
                <div class="sign-box"></div>
                <span class="label">Receiver's Sign & Stamp</span>
            </div>
            <div class="receipt-qr-cell" style="${termsWidth}">
                <p style="text-align:left;margin:0;padding:0;">1. Consignor is fully responsible for restricted/prohibited items. 2. This is a Customer Copy, not a Tax Invoice. 3. This receipt means shipment has been handed over for shipping. 4. TAT may differ due to transport, air traffic or natural calamity. 5. Custom, Clearance and Penalty not paid here. 6. Higher Value shipments must be insured by shipper. 7. Freight refund not entertained for service failure due to strikes, floods, fire, accidents or natural calamities. 8. NO FRAGILE or Perishable items under Carrier's Risk. 9. This receipt has 30 days life from booking date. 10. Carrier's liabilities are specifically limited. 11. Carrier has the right to open consignment for inspection.</p>
            </div>
            ${qrCell}
        </div>${disclaimer}` : disclaimer;

    return `${getReceiptStyles()}
    <div class="receipt-wrapper">
        <div class="receipt-header">
            <div style="font-size:16px;font-weight:bold;">${copyType}</div>
            <div style="font-size:10px;font-weight:normal;color:#555;">Informational Copy</div>
        </div>
        <div class="receipt-meta">
            <div class="receipt-meta-cell"><strong>Date:</strong> ${orderDate}</div>
            <div class="receipt-meta-cell" style="grid-row:1/3;grid-column:2/3;display:flex;align-items:center;justify-content:center;padding:6px;border-top:none;font-size:18px;font-weight:bold;text-transform:uppercase;text-align:center;letter-spacing:2px;">
                ${formatCarrierName(carrierName)}
            </div>
            <div class="receipt-meta-cell" style="grid-row:1/3;grid-column:3/4;border-left:1px solid #333;border-top:none;border-right:none;padding:0.5rem;">
                <div class="receipt-barcode-container">${buildCode128Svg(awb, 'receipt-barcode')}</div>
            </div>
            <div class="receipt-meta-cell" style="border-right:1px solid #333;"><strong>Ref No:</strong> ${ref}</div>
        </div>
        <div class="receipt-party">
            <div class="receipt-party-cell">
                <span class="label">Shipper</span>
                <div class="name">${cnorName}</div>
                <div>${cnorAddress}</div>
                <div><strong>Contact:</strong> ${cnorMobile}</div>
            </div>
            <div class="receipt-party-cell">
                <span class="label">Consignee</span>
                <div class="name">${cneeName}</div>
                <div>${cneeAddress}</div>
                <div><strong>Contact:</strong> ${cneeMobile}</div>
            </div>
        </div>
        <div class="receipt-details">
            <div class="receipt-details-cell" style="flex-grow:2;"><span class="label">Payment Mode</span><span class="value">${paymentMode}</span></div>
            <div class="receipt-details-cell" style="flex-grow:1;"><span class="label">Pieces</span><span class="value">${pieces}</span></div>
            <div class="receipt-details-cell" style="flex-grow:1;"><span class="label">Weight (Kg)</span><span class="value">${weight}</span></div>
            <div class="receipt-details-cell" style="flex-grow:2;"><span class="label">Service</span><span class="value">${modeName}</span></div>
            <div class="receipt-details-cell" style="flex-grow:2;"><span class="label">${hasCOD ? 'COD' : 'Value'}</span><span class="value">INR ${hasCOD ? parseFloat(order.VALUE || 0).toFixed(2) : totalAmt.toFixed(2)}</span></div>
        </div>
        ${multiboxTableHtml}
        <table class="receipt-table" style="${multiboxTableHtml ? '' : 'border-top:2px solid #000;'}">
            <thead class="receipt-table-header"><tr>
                <th class="receipt-table-cell" style="width:5%;">#</th>
                <th class="receipt-table-cell" style="width:30%;">Product</th>
                <th class="receipt-table-cell">Doc #</th>
                <th class="receipt-table-cell">E-Way</th>
                <th class="receipt-table-cell text-right" style="width:15%;">Amount</th>
            </tr></thead>
            <tbody>${productTableHtml}</tbody>
        </table>
        ${chargesHtml}
        ${footerHtml}
    </div>`;
}

function buildReceipt(order, cnor, cnee, products, branch)   { return _buildReceiptHtml(order, cnor, cnee, products, 'CLIENT COPY', branch); }
function buildPOD(order, cnor, cnee, products, branch)        { return _buildReceiptHtml(order, cnor, cnee, products, 'POD COPY', branch); }
function buildOfficeCopy(order, cnor, cnee, products, branch) { return _buildReceiptHtml(order, cnor, cnee, products, 'OFFICE COPY', branch); }

function _psNumToWords(n) {
    const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    n = Math.round(Math.abs(Number(n) || 0));
    if (!n) return 'Zero';
    if (n < 20) return a[n];
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 ? ' ' + a[n % 10] : '');
    if (n < 1000) return a[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + _psNumToWords(n % 100) : '');
    if (n < 100000) return _psNumToWords(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 ? ' ' + _psNumToWords(n % 1000) : '');
    if (n < 10000000) return _psNumToWords(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 ? ' ' + _psNumToWords(n % 100000) : '');
    return _psNumToWords(Math.floor(n / 10000000)) + ' Crore' + (n % 10000000 ? ' ' + _psNumToWords(n % 10000000) : '');
}

function _psFmtNow() {
    const d = new Date();
    const p = (v) => String(v).padStart(2, '0');
    return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function _psPayMode(order) {
    const hasCod = order.COD === 'Y' || parseFloat(order.COD || 0) > 0;
    const hasTopay = order.TOPAY === 'Y' || order.TOPAY === 'Yes' || parseFloat(order.TOPAY_CHG || 0) > 0;
    if (hasCod && hasTopay) return 'TOPAY + COD';
    if (hasCod) return 'COD';
    if (hasTopay) return 'TO PAY';
    return 'PREPAID';
}

function _psPartyAddr(p) {
    if (!p) return '—';
    const addr = String(p.ADDRESS || '').trim().replace(/,+$/, '');
    const addrLow = addr.toLowerCase();
    const parts = [];
    if (addr) parts.push(addr);
    const city = String(p.CITY || '').trim();
    const state = String(p.STATE || '').trim();
    const pin = String(p.PINCODE || '').trim();
    const cityMissing = city && !addrLow.includes(city.toLowerCase());
    const stateMissing = state && !addrLow.includes(state.toLowerCase());
    const pinMissing = pin && !addrLow.includes(pin.toLowerCase());
    const cityState = [cityMissing ? city : '', stateMissing ? state : ''].filter(Boolean).join(', ');
    if (cityState) parts.push(cityState);
    const joined = parts.join(', ');
    const withPin = pinMissing ? (joined ? `${joined} - ${pin}` : pin) : joined;
    return _esc(withPin || '—');
}

function _psChecklistHtml() {
    return `<div class="ps-checklist">
        <span class="lbl">QC Check:</span>
        <span>&#9744; Sealed Properly</span>
        <span>&#9744; Label Pasted</span>
        <span>&#9744; Invoice / E-Way Attached</span>
        <span>&#9744; Fragile Sticker</span>
        <span>&#9744; Weight Verified</span>
    </div>`;
}

function getPackingSlipStyles() {
    return `<style>
        .ps-wrapper,.ps-wrapper *{box-sizing:border-box;}
        .ps-wrapper{font-family:Arial,"Helvetica Neue",Helvetica,sans-serif;font-size:10.5px;line-height:1.32;color:#000;width:calc(100% - 2px);max-width:198mm;min-height:280mm;margin:0 auto;border:1.5px solid #000;background:#fff;display:block;}
        .ps-page-tbl{width:100%;height:280mm;border-collapse:collapse;table-layout:fixed;}
        .ps-page-tbl > thead{display:table-header-group;}
        .ps-page-tbl > tfoot{display:table-footer-group;}
        .ps-page-tbl > thead > tr > td,.ps-page-tbl > tbody > tr > td,.ps-page-tbl > tfoot > tr > td{padding:0;border:none;vertical-align:top;}
        .ps-page-tbl > tbody > tr.ps-bottom-row > td{vertical-align:bottom;height:1px;}
        .ps-page-hdr-inner{display:flex;justify-content:space-between;align-items:center;border-bottom:1.5px solid #000;padding:5px 8px;background:#fff;}
        .ps-page-hdr-meta{font-size:8.5px;color:#333;text-align:right;line-height:1.35;}
        .ps-page-hdr-title{font-size:14px;font-weight:bold;text-transform:uppercase;letter-spacing:0.4px;}
        .ps-page-hdr-sub{font-size:9px;color:#222;margin-top:1px;}
        .ps-page-ftr-inner{display:flex;justify-content:space-between;align-items:center;border-top:1px solid #000;padding:3px 8px;font-size:8.5px;font-weight:bold;background:#fafafa;}
        .ps-head{text-align:center;border-bottom:1.5px solid #000;padding:7px 10px;position:relative;}
        .ps-title{font-size:15px;font-weight:bold;text-transform:uppercase;letter-spacing:0.5px;}
        .ps-sub{font-size:9.5px;color:#222;margin-top:2px;}
        .ps-tag{font-size:8.5px;font-weight:bold;position:absolute;right:8px;top:7px;}
        .ps-print-ts{font-size:8px;color:#444;position:absolute;left:8px;top:7px;}
        .ps-grid{display:grid;grid-template-columns:54% 46%;border-bottom:1.5px solid #000;}
        .ps-col-l{border-right:1px solid #000;padding:0;min-width:0;}
        .ps-party-blk{padding:6px 8px;overflow-wrap:break-word;}
        .ps-party-blk+.ps-party-blk{border-top:1px solid #000;}
        .ps-party-blk .lbl{font-size:8.5px;color:#555;text-transform:uppercase;font-weight:bold;}
        .ps-party-blk .name{font-size:11.5px;font-weight:bold;margin:1px 0;}
        .ps-party-blk .extra{font-size:9px;color:#222;margin-top:2px;}
        .ps-party-blk.ps-shipper{font-size:8.8px;line-height:1.28;}
        .ps-party-blk.ps-shipper .name{font-size:10.5px;}
        .ps-party-blk.ps-shipper .extra{font-size:8.2px;}
        .ps-party-blk.ps-consignee{font-size:11.5px;line-height:1.38;}
        .ps-party-blk.ps-consignee .name{font-size:13.5px;}
        .ps-party-blk.ps-consignee .extra{font-size:10px;}
        .ps-col-r{padding:0;min-width:0;}
        .ps-meta-tbl{width:100%;table-layout:fixed;border-collapse:collapse;font-size:9.5px;height:100%;}
        .ps-meta-tbl td{padding:3.5px 6px;border-bottom:1px solid #000;vertical-align:top;overflow-wrap:break-word;}
        .ps-meta-tbl tr:last-child td{border-bottom:none;}
        .ps-meta-tbl .mc{border-right:1px solid #000;width:50%;}
        .ps-dispatch{display:grid;grid-template-columns:repeat(4,1fr);border-bottom:1.5px solid #000;background:#fafafa;font-size:9px;}
        .ps-dispatch > div{padding:4px 6px;border-right:1px solid #000;min-width:0;overflow-wrap:break-word;}
        .ps-dispatch > div:last-child{border-right:none;}
        .ps-dispatch .lbl{font-size:7.8px;color:#555;text-transform:uppercase;font-weight:bold;}
        .ps-dispatch .val{font-weight:bold;margin-top:1px;}
        .ps-body{display:block;}
        .ps-filler{display:none;}
        .ps-table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:10px;border-bottom:1.5px solid #000;}
        .ps-table thead{display:table-header-group;}
        .ps-table tfoot{display:table-row-group;}
        .ps-table tr{page-break-inside:avoid;break-inside:avoid;}
        .ps-table th{background:#f2f2f2;border-bottom:1.5px solid #000;border-right:1px solid #000;padding:4.5px 5px;font-weight:bold;text-align:left;overflow-wrap:break-word;}
        .ps-table th:last-child,.ps-table td:last-child{border-right:none;}
        .ps-table td{padding:4.5px 5px;border-bottom:1px solid #999;border-right:1px solid #000;vertical-align:middle;overflow-wrap:break-word;}
        .ps-totals td{border-top:1.5px solid #000;border-bottom:none;font-weight:bold;background:#fafafa;padding:5px;}
        .tc{text-align:center !important;} .tr{text-align:right !important;}
        .ps-bottom{page-break-inside:avoid;break-inside:avoid;border-top:1.5px solid #000;}
        .ps-summary-bar{display:grid;grid-template-columns:58% 42%;border-top:0;font-size:9px;background:#fafafa;}
        .ps-words{padding:5px 8px;border-right:1px solid #000;overflow-wrap:break-word;}
        .ps-wt-sum{padding:5px 8px;display:flex;justify-content:space-between;align-items:center;gap:4px;text-align:center;}
        .ps-wt-sum .lbl{font-size:7.5px;color:#555;text-transform:uppercase;font-weight:bold;}
        .ps-wt-sum .val{font-size:10px;font-weight:bold;}
        .ps-checklist{display:flex;flex-wrap:wrap;justify-content:space-between;gap:5px;padding:5px 8px;border-top:1px solid #000;font-size:9px;background:#fff;}
        .ps-checklist .lbl{font-weight:bold;text-transform:uppercase;font-size:8px;color:#333;}
        .ps-decl-box{padding:6px 8px;border-top:1.5px solid #000;font-size:8.2px;color:#222;line-height:1.4;}
        .ps-decl-box .lbl{font-size:8.5px;font-weight:bold;text-transform:uppercase;margin-bottom:2px;}
        .ps-sig{display:grid;grid-template-columns:1fr 1fr 1fr;border-top:1.5px solid #000;}
        .ps-sig-box{padding:7px 8px;border-right:1px solid #000;font-size:9px;display:flex;flex-direction:column;justify-content:space-between;min-height:76px;}
        .ps-sig-box:last-child{border-right:none;}
        .ps-sig-line{border-top:1px solid #777;padding-top:3px;font-weight:bold;font-size:9px;}
        .ps-note{text-align:center;font-size:8.5px;padding:3px;font-weight:bold;background:#fafafa;border-top:1px solid #000;}
        .ps-sec-title{background:#fafafa;border-bottom:1px solid #000;padding:3.5px 6px;font-size:9px;font-weight:bold;text-transform:uppercase;letter-spacing:0.35px;}
        @media print{@page{margin:6mm;@bottom-right{content:"Page " counter(page) " of " counter(pages);font-size:8px;font-family:Arial,sans-serif;color:#444;}}html,body{height:100%;padding:0;margin:0;}.ps-wrapper{margin:0 auto;width:calc(100% - 2px)!important;max-width:calc(100% - 2px)!important;min-height:calc(100% - 2px);height:calc(100% - 2px);overflow:visible;}.ps-page-tbl{height:100%;}
        .ps-page-tbl > thead{display:table-header-group;}
        .ps-page-tbl > tfoot{display:table-footer-group;}
        .ps-table{page-break-inside:auto;break-inside:auto;}
        .ps-table thead{display:table-header-group;}
        .ps-table tfoot{display:table-row-group;}
        .ps-table tr{page-break-inside:avoid;break-inside:avoid;}
        .ps-sec-title{page-break-after:avoid;break-after:avoid;}
        .ps-bottom{page-break-inside:avoid;break-inside:avoid;border-top:1.5px solid #000;}}
        .ps-page-hdr-inner .ps-hdr-bc{width:290px!important;min-width:220px!important;}
        .ps-page-hdr-inner .ps-hdr-bc svg{width:290px!important;height:58px!important;}
        @media print and (max-width:165mm){
        .ps-page-hdr-inner .ps-hdr-bc{width:190px!important;min-width:150px!important;}
        .ps-page-hdr-inner .ps-hdr-bc svg{width:190px!important;height:40px!important;}
        .ps-wrapper{font-size:8px!important;line-height:1.22!important;}
        .ps-page-hdr-inner{padding:3px 5px!important;}
        .ps-page-hdr-title{font-size:11px!important;}
        .ps-page-hdr-sub,.ps-page-hdr-meta{font-size:7px!important;}
        .ps-party-blk{padding:4px 5px!important;}
        .ps-party-blk .name{font-size:9px!important;}
        .ps-party-blk .extra,.ps-party-blk .lbl{font-size:7px!important;}
        .ps-party-blk.ps-shipper{font-size:7px!important;}
        .ps-party-blk.ps-shipper .name{font-size:8px!important;}
        .ps-party-blk.ps-consignee{font-size:9px!important;}
        .ps-party-blk.ps-consignee .name{font-size:10.5px!important;}
        .ps-meta-tbl{font-size:7.5px!important;}
        .ps-meta-tbl td{padding:2px 4px!important;}
        .ps-dispatch{font-size:7px!important;}
        .ps-dispatch > div{padding:2.5px 4px!important;}
        .ps-dispatch .lbl{font-size:6.2px!important;}
        .ps-sec-title{padding:2px 4px!important;font-size:7.5px!important;}
        .ps-table{font-size:7.5px!important;}
        .ps-table th,.ps-table td{padding:2.5px 3px!important;}
        .ps-summary-bar{font-size:7.5px!important;}
        .ps-words,.ps-wt-sum{padding:3px 5px!important;}
        .ps-wt-sum .val{font-size:8px!important;}
        .ps-checklist{padding:3px 5px!important;font-size:7px!important;gap:3px!important;}
        .ps-decl-box{padding:4px 5px!important;font-size:6.5px!important;line-height:1.25!important;}
        .ps-sig-box{padding:4px 5px!important;min-height:46px!important;font-size:7.5px!important;}
        .ps-sig-line{font-size:7px!important;}
        .ps-page-ftr-inner{padding:2px 5px!important;font-size:7px!important;}
        }
    </style>`;
}

function buildDocs(order, cnor, cnee, products) {
    const rawAwb      = order.AWB_NUMBER || order.REFERENCE || 'N/A';
    const ref         = _esc(order.REFERENCE || 'N/A');
    const awb         = _esc(rawAwb);
    const orderDate   = _esc(fmtDate(order.ORDER_DATE, 'date'));
    const carrierName = _esc(order.CARRIER || 'N/A');
    const modeRecord  = modesDataMap.get(order.MODE);
    const modeName    = _esc((typeof modeRecord === 'string' ? modeRecord : (modeRecord?.MODE || modeRecord?.NAME)) || order.MODE || 'N/A');
    const weight      = parseFloat(order.WEIGHT || 0).toFixed(2);
    const pieces      = _esc(order.PIECS || 1);
    const payMode     = _esc(_psPayMode(order));
    const branchCode  = _esc(order.BRANCH || 'MAIN');
    const routeText   = _esc(`${cnor?.CITY || 'Origin'} -> ${cnee?.CITY || 'Dest'}${cnee?.PINCODE ? ' (' + cnee.PINCODE + ')' : ''}`);
    const printedAt   = _esc(_psFmtNow());

    const cnorName   = _esc(cnor?.NAME || 'N/A');
    const cnorAddr   = _psPartyAddr(cnor);
    const cnorMobile = _esc(cnor?.MOBILE || 'N/A');
    const cnorExtra  = [cnor?.GSTIN ? `<b>GSTIN:</b> ${_esc(cnor.GSTIN)}` : '', cnor?.EMAIL ? `<b>Email:</b> ${_esc(cnor.EMAIL)}` : ''].filter(Boolean).join(' · ');
    const cneeName   = _esc(cnee?.NAME || 'N/A');
    const cneeAddr   = _psPartyAddr(cnee);
    const cneeMobile = _esc(cnee?.MOBILE || 'N/A');
    const cneeExtra  = [cnee?.GSTIN ? `<b>GSTIN:</b> ${_esc(cnee.GSTIN)}` : '', cnee?.EMAIL ? `<b>Email:</b> ${_esc(cnee.EMAIL)}` : ''].filter(Boolean).join(' · ');

    let totalAmt = 0;
    let rows = '';
    products.forEach((p, i) => {
        const amt = parseFloat(p.AMOUNT || 0);
        totalAmt += amt;
        rows += `<tr>
            <td class="tc">${i + 1}</td>
            <td>${_esc(p.PRODUCT || 'N/A')}</td>
            <td class="tc">${_esc(p.DOC_NUMBER || 'N/A')}</td>
            <td class="tc">${_esc(p.DOC_TYPE || 'N/A')}</td>
            <td class="tc">${_esc(p.EWAY_IF || 'N/A')}</td>
            <td class="tr"><b>${amt.toFixed(2)}</b></td>
            <td></td>
        </tr>`;
    });

    if (products.length === 0)
        rows = `<tr><td colspan="7" class="tc" style="padding:10px;color:#666;">No product data.</td></tr>`;

    return `${getPackingSlipStyles()}
    <div class="ps-wrapper">
        <div class="ps-head">
            <div class="ps-print-ts">Printed: ${printedAt}</div>
            <div class="ps-title">PRODUCT PACKING SLIP</div>
            <div class="ps-sub">${carrierName} · ${modeName} · Branch: ${branchCode}</div>
            <div class="ps-tag">(ORIGINAL COPY)</div>
        </div>
        <div class="ps-grid">
            <div class="ps-col-l">
                <div class="ps-party-blk ps-shipper">
                    <div class="lbl">From (Shipper)</div>
                    <div class="name">${cnorName}</div>
                    <div>${cnorAddr}</div>
                    <div class="extra"><b>Mob:</b> ${cnorMobile}${cnorExtra ? ' · ' + cnorExtra : ''}</div>
                </div>
                <div class="ps-party-blk ps-consignee">
                    <div class="lbl">To (Consignee)</div>
                    <div class="name">${cneeName}</div>
                    <div>${cneeAddr}</div>
                    <div class="extra"><b>Mob:</b> ${cneeMobile}${cneeExtra ? ' · ' + cneeExtra : ''}</div>
                </div>
            </div>
            <div class="ps-col-r">
                <table class="ps-meta-tbl">
                    <tr>
                        <td class="mc"><b>AWB No.</b><br><b>${awb}</b></td>
                        <td><b>Date</b><br><b>${orderDate}</b></td>
                    </tr>
                    <tr>
                        <td class="mc"><b>Ref No.</b><br>${ref}</td>
                        <td><b>Payment Mode</b><br>${payMode}</td>
                    </tr>
                    <tr>
                        <td class="mc"><b>Pieces</b><br>${pieces}</td>
                        <td><b>Weight (kg)</b><br>${weight}</td>
                    </tr>
                    <tr>
                        <td colspan="2" class="tc" style="padding:4px 6px;">${buildCode128Svg(rawAwb, 'docs-barcode')}</td>
                    </tr>
                </table>
            </div>
        </div>
        <div class="ps-dispatch">
            <div><div class="lbl">Carrier / Mode</div><div class="val">${carrierName} / ${modeName}</div></div>
            <div><div class="lbl">Route</div><div class="val">${routeText}</div></div>
            <div><div class="lbl">Branch</div><div class="val">${branchCode}</div></div>
            <div><div class="lbl">Vehicle / Run Sheet</div><div class="val">______________</div></div>
        </div>
        <div class="ps-body">
            <table class="ps-table">
                <thead><tr>
                    <th class="tc" style="width:32px;">Sr</th>
                    <th>Product / Description</th>
                    <th class="tc">Doc No</th>
                    <th class="tc">Doc Type</th>
                    <th class="tc">E-Way Bill</th>
                    <th class="tr" style="width:92px;">Amount (&#8377;)</th>
                    <th style="width:80px;">Remarks</th>
                </tr></thead>
                <tbody>${rows}</tbody>
                <tfoot><tr class="ps-totals">
                    <td colspan="5" class="tr">TOTAL (${products.length} item${products.length !== 1 ? 's' : ''})</td>
                    <td class="tr">&#8377;${totalAmt.toFixed(2)}</td>
                    <td></td>
                </tr></tfoot>
            </table>
            <div class="ps-filler"></div>
        </div>
        <div class="ps-bottom">
            <div class="ps-summary-bar">
                <div class="ps-words"><b>Amount (in words):</b> INR Indian Rupees ${_esc(_psNumToWords(totalAmt))} Only</div>
                <div class="ps-wt-sum">
                    <div><div class="lbl">Pieces</div><div class="val">${pieces}</div></div>
                    <div><div class="lbl">Actual Wt</div><div class="val">${weight} kg</div></div>
                    <div><div class="lbl">Value</div><div class="val">&#8377;${totalAmt.toFixed(2)}</div></div>
                </div>
            </div>
            ${_psChecklistHtml()}
            <div class="ps-sig">
                <div class="ps-sig-box">
                    <div><b>Declaration:</b> Contents listed above are true and correct to the best of our knowledge.</div>
                    <div class="ps-sig-line">Packed By (Name / Sign / Time)</div>
                </div>
                <div class="ps-sig-box" style="text-align:center;">
                    <div style="font-size:9px;color:#555;">Received in Good Condition</div>
                    <div class="ps-sig-line">Receiver's Sign &amp; Stamp</div>
                </div>
                <div class="ps-sig-box" style="text-align:right;">
                    <div style="font-size:9.5px;">for <b>${cnorName}</b></div>
                    <div class="ps-sig-line">Checked By / Auth. Signatory</div>
                </div>
            </div>
            <div class="ps-note">This is a Computer Generated Document</div>
        </div>
    </div>`;
}

function buildMultibox(order, cnor, cnee, products, multiboxItems) {
    const rawAwb      = order.AWB_NUMBER || order.REFERENCE || 'N/A';
    const ref         = _esc(order.REFERENCE || 'N/A');
    const awb         = _esc(rawAwb);
    const orderDate   = _esc(fmtDate(order.ORDER_DATE, 'date'));
    const carrierName = _esc(order.CARRIER || 'N/A');
    const modeRecord  = modesDataMap.get(order.MODE);
    const modeName    = _esc((typeof modeRecord === 'string' ? modeRecord : (modeRecord?.MODE || modeRecord?.NAME)) || order.MODE || 'N/A');
    const weight      = parseFloat(order.WEIGHT || 0).toFixed(2);
    const pieces      = _esc(multiboxItems.length || order.PIECS || 1);
    const payMode     = _esc(_psPayMode(order));
    const branchCode  = _esc(order.BRANCH || 'MAIN');
    const routeText   = _esc(`${cnor?.CITY || 'Origin'} -> ${cnee?.CITY || 'Dest'}${cnee?.PINCODE ? ' (' + cnee.PINCODE + ')' : ''}`);
    const printedAt   = _esc(_psFmtNow());

    const cnorName   = _esc(cnor?.NAME || 'N/A');
    const cnorAddr   = _psPartyAddr(cnor);
    const cnorMobile = _esc(cnor?.MOBILE || 'N/A');
    const cnorExtra  = [cnor?.GSTIN ? `<b>GSTIN:</b> ${_esc(cnor.GSTIN)}` : '', cnor?.EMAIL ? `<b>Email:</b> ${_esc(cnor.EMAIL)}` : ''].filter(Boolean).join(' · ');
    const cneeName   = _esc(cnee?.NAME || 'N/A');
    const cneeAddr   = _psPartyAddr(cnee);
    const cneeMobile = _esc(cnee?.MOBILE || 'N/A');
    const cneeExtra  = [cnee?.GSTIN ? `<b>GSTIN:</b> ${_esc(cnee.GSTIN)}` : '', cnee?.EMAIL ? `<b>Email:</b> ${_esc(cnee.EMAIL)}` : ''].filter(Boolean).join(' · ');

    let totalWt = 0, totalVolWt = 0, totalChgWt = 0;
    let rows = '';
    multiboxItems.forEach((b, i) => {
        const wt    = parseFloat(b.WEIGHT  || 0);
        const chgWt = parseFloat(b.CHG_WT || 0);
        const L = parseFloat(b.LENGTH  || 0);
        const B = parseFloat(b.BREADTH || 0);
        const H = parseFloat(b.HIGHT   || 0);
        const volNum = L && B && H ? (L * B * H) / 5000 : 0;
        totalWt    += wt;
        totalVolWt += volNum;
        totalChgWt += chgWt;
        rows += `<tr>
            <td class="tc">${_esc(b.BOX_NUM || (i + 1))}</td>
            <td class="tr">${wt.toFixed(2)}</td>
            <td class="tc">${L} × ${B} × ${H}</td>
            <td class="tr">${volNum > 0 ? volNum.toFixed(2) : 'N/A'}</td>
            <td class="tr"><b>${chgWt.toFixed(2)}</b></td>
            <td></td>
        </tr>`;
    });

    if (multiboxItems.length === 0)
        rows = `<tr><td colspan="6" class="tc" style="padding:10px;color:#666;">No multibox data.</td></tr>`;

    return `${getPackingSlipStyles()}
    <div class="ps-wrapper">
        <div class="ps-head">
            <div class="ps-print-ts">Printed: ${printedAt}</div>
            <div class="ps-title">PACKING SLIP</div>
            <div class="ps-sub">${carrierName} · ${modeName} · Branch: ${branchCode}</div>
            <div class="ps-tag">(ORIGINAL COPY)</div>
        </div>
        <div class="ps-grid">
            <div class="ps-col-l">
                <div class="ps-party-blk ps-shipper">
                    <div class="lbl">From (Shipper)</div>
                    <div class="name">${cnorName}</div>
                    <div>${cnorAddr}</div>
                    <div class="extra"><b>Mob:</b> ${cnorMobile}${cnorExtra ? ' · ' + cnorExtra : ''}</div>
                </div>
                <div class="ps-party-blk ps-consignee">
                    <div class="lbl">To (Consignee)</div>
                    <div class="name">${cneeName}</div>
                    <div>${cneeAddr}</div>
                    <div class="extra"><b>Mob:</b> ${cneeMobile}${cneeExtra ? ' · ' + cneeExtra : ''}</div>
                </div>
            </div>
            <div class="ps-col-r">
                <table class="ps-meta-tbl">
                    <tr>
                        <td class="mc"><b>AWB No.</b><br><b>${awb}</b></td>
                        <td><b>Date</b><br><b>${orderDate}</b></td>
                    </tr>
                    <tr>
                        <td class="mc"><b>Ref No.</b><br>${ref}</td>
                        <td><b>Payment Mode</b><br>${payMode}</td>
                    </tr>
                    <tr>
                        <td class="mc"><b>Total Boxes</b><br>${pieces}</td>
                        <td><b>Order Wt (kg)</b><br>${weight}</td>
                    </tr>
                    <tr>
                        <td colspan="2" class="tc" style="padding:4px 6px;">${buildCode128Svg(rawAwb, 'multibox-barcode')}</td>
                    </tr>
                </table>
            </div>
        </div>
        <div class="ps-dispatch">
            <div><div class="lbl">Carrier / Mode</div><div class="val">${carrierName} / ${modeName}</div></div>
            <div><div class="lbl">Route</div><div class="val">${routeText}</div></div>
            <div><div class="lbl">Branch</div><div class="val">${branchCode}</div></div>
            <div><div class="lbl">Vehicle / Run Sheet</div><div class="val">______________</div></div>
        </div>
        <div class="ps-body">
            <table class="ps-table">
                <thead><tr>
                    <th class="tc" style="width:65px;">Box #</th>
                    <th class="tr">Weight (kg)</th>
                    <th class="tc">L × B × H (cm)</th>
                    <th class="tr">Vol. Wt (kg)</th>
                    <th class="tr">Chg. Wt (kg)</th>
                    <th style="width:100px;">Remarks</th>
                </tr></thead>
                <tbody>${rows}</tbody>
                <tfoot><tr class="ps-totals">
                    <td class="tc">TOTAL (${multiboxItems.length})</td>
                    <td class="tr">${totalWt.toFixed(2)}</td>
                    <td class="tc">—</td>
                    <td class="tr">${totalVolWt.toFixed(2)}</td>
                    <td class="tr">${totalChgWt.toFixed(2)}</td>
                    <td></td>
                </tr></tfoot>
            </table>
            <div class="ps-filler"></div>
        </div>
        <div class="ps-bottom">
            <div class="ps-summary-bar">
                <div class="ps-words"><b>Remarks:</b> Verified box dimensions and weight details for dispatch.</div>
                <div class="ps-wt-sum">
                    <div><div class="lbl">Actual Wt</div><div class="val">${totalWt.toFixed(2)} kg</div></div>
                    <div><div class="lbl">Vol. Wt</div><div class="val">${totalVolWt.toFixed(2)} kg</div></div>
                    <div><div class="lbl">Charged Wt</div><div class="val">${totalChgWt.toFixed(2)} kg</div></div>
                </div>
            </div>
            ${_psChecklistHtml()}
            <div class="ps-sig">
                <div class="ps-sig-box">
                    <div><b>Declaration:</b> All boxes counted, sealed and weighed before handover.</div>
                    <div class="ps-sig-line">Packed By (Name / Sign / Time)</div>
                </div>
                <div class="ps-sig-box" style="text-align:center;">
                    <div style="font-size:9px;color:#555;">Received in Good Condition</div>
                    <div class="ps-sig-line">Receiver's Sign &amp; Stamp</div>
                </div>
                <div class="ps-sig-box" style="text-align:right;">
                    <div style="font-size:9.5px;">for <b>${cnorName}</b></div>
                    <div class="ps-sig-line">Checked By / Auth. Signatory</div>
                </div>
            </div>
            <div class="ps-note">This is a Computer Generated Document</div>
        </div>
    </div>`;
}

// --- OPEN DOC IN NEW TAB ---
function _openInNewTab(title, bodyHtml) {
    const jsSrc = getJsBarcodeSrc();
    const barcodeScript = `
        <script src="${jsSrc}"><\/script>
        <script>
            window.addEventListener('load', function() {
                document.querySelectorAll('svg.barcode-svg[data-value]').forEach(function(el) {
                    try {
                        var val = el.getAttribute('data-value');
                        if (val) JsBarcode(el, val, { format:'CODE128', displayValue:true, fontSize:14, margin:5, height:40, width:2 });
                    } catch(e) { console.error('Barcode error:', e); }
                });
            });
        <\/script>`;

    const html = `<!DOCTYPE html><html><head>
        <meta charset="UTF-8">
        <title>${title}</title>
        <style>body{margin:0;padding:1rem;background:#f3f4f6;} @media print{body{padding:0;background:#fff;}}</style>
    </head><body>
        ${bodyHtml}
        ${barcodeScript}
    </body></html>`;

    const blob = new Blob([html], { type: 'text/html' });
    const url  = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function _downloadDoc(title, bodyHtml) {
    const jsSrc = getJsBarcodeSrc();
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${title}</title>
        <style>body{margin:0;padding:1rem;background:#f3f4f6;}@media print{body{padding:0;background:#fff;}}</style>
    </head><body>${bodyHtml}
        <script src="${jsSrc}"><\/script>
        <script>window.addEventListener('load',function(){document.querySelectorAll('svg.barcode-svg[data-value]').forEach(function(el){try{var v=el.getAttribute('data-value');if(v)JsBarcode(el,v,{format:'CODE128',displayValue:true,fontSize:14,margin:5,height:40,width:2});}catch(e){}});});<\/script>
    </body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = `${title}.html`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function _getSelectedOrder() {
    if (!currentSelectedRef) { showNotification('No shipment selected.', 'error'); return null; }
    const order = allOrders.find(o => o.REFERENCE === currentSelectedRef);
    if (!order) { showNotification('Order data not found.', 'error'); return null; }
    return order;
}

function printSelectedShipmentLabel() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor         = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee         = b2b2cDataMap.get(order.CONSIGNEE);
    const products     = productDataMap.get(order.REFERENCE) || [];
    const multiboxItems = multiboxDataMap.get(order.REFERENCE) || [];
    const awb          = order.AWB_NUMBER || order.REFERENCE;
    const pieces       = multiboxItems.length > 0 ? multiboxItems.length : (order.PIECS || 1);
    const layout   = window._labelLayout || '4up-portrait';
    const isPortrait = layout === '4up-portrait';
    const pageStyle    = `<style>@page{size:A4 ${isPortrait?'portrait':'landscape'};margin:8mm;}
        body{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;align-content:flex-start;row-gap:${isPortrait?'6mm':'0'};column-gap:0;margin:0;padding:0;}
        .label-wrapper{width:${isPortrait?'48.5%':'49%'};max-width:${isPortrait?'48.5%':'49%'}!important;border:1px solid #000!important;box-shadow:none!important;margin:0;padding:0;box-sizing:border-box;page-break-inside:avoid;
            height:${isPortrait?'136mm':'192mm'}!important;display:flex;flex-direction:column;overflow:hidden;}
        ${isPortrait ? `
        .label-logo{font-size:13px!important;}
        .label-cell{padding:2px 4px!important;font-size:10px!important;}
        .label-row:nth-child(1) .label-cell{font-size:10px!important;}
        .label-row:nth-child(2) .label-cell{font-size:11px!important;}
        .font-xxl{font-size:18px!important;}
        .label-header-sm{font-size:8px!important;}
        .barcode-container{padding:2px 6px!important;}
        .barcode-container svg{height:55px!important;width:100%!important;}
        .barcode-number{font-size:12px!important;letter-spacing:1px!important;}
        .label-table td,.label-table th{padding:1px 3px!important;font-size:9px!important;}
        .consignee-details div:nth-child(2){font-size:20px!important;}
        .consignee-details div:nth-child(3){font-size:14px!important;}
        .consignee-details div:nth-child(4){font-size:14px!important;}
        ` : ''}
    </style>`;

    let bodyHtml = pageStyle + getLabelStyles();

    if (multiboxItems.length > 0) {
        for (let i = 0; i < pieces; i++) {
            bodyHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'box', index:i });
        }
        bodyHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'summary' });
    } else {
        bodyHtml += buildLabel(order, cnor, cnee, products, [], { type:'box', index:0 });
    }

    _openInNewTab(`Label - ${awb}`, bodyHtml);
}

function printSelectedShipmentReceipt() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor     = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee     = b2b2cDataMap.get(order.CONSIGNEE);
    const products = productDataMap.get(order.REFERENCE) || [];
    const branch   = branchDataMap.get(order.BRANCH);
    _openInNewTab(`Receipt - ${order.AWB_NUMBER||order.REFERENCE}`, buildReceipt(order, cnor, cnee, products, branch));
}

function printSelectedShipmentPOD() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor     = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee     = b2b2cDataMap.get(order.CONSIGNEE);
    const products = productDataMap.get(order.REFERENCE) || [];
    const branch   = branchDataMap.get(order.BRANCH);
    _openInNewTab(`POD - ${order.AWB_NUMBER||order.REFERENCE}`, buildPOD(order, cnor, cnee, products, branch));
}

function printSelectedShipmentOfficeCopy() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor     = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee     = b2b2cDataMap.get(order.CONSIGNEE);
    const products = productDataMap.get(order.REFERENCE) || [];
    const branch   = branchDataMap.get(order.BRANCH);
    _openInNewTab(`Office Copy - ${order.AWB_NUMBER||order.REFERENCE}`, buildOfficeCopy(order, cnor, cnee, products, branch));
}

function printSelectedShipmentDocs() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor     = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee     = b2b2cDataMap.get(order.CONSIGNEE);
    const products = productDataMap.get(order.REFERENCE) || [];
    _openInNewTab(`Docs - ${order.AWB_NUMBER||order.REFERENCE}`, buildDocs(order, cnor, cnee, products));
}

function printSelectedShipmentMultibox() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor         = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee         = b2b2cDataMap.get(order.CONSIGNEE);
    const products     = productDataMap.get(order.REFERENCE) || [];
    const multiboxItems = multiboxDataMap.get(order.REFERENCE) || [];
    _openInNewTab(`Multibox - ${order.AWB_NUMBER||order.REFERENCE}`, buildMultibox(order, cnor, cnee, products, multiboxItems));
}

function printSelectedShipmentAll() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor          = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee          = b2b2cDataMap.get(order.CONSIGNEE);
    const products      = productDataMap.get(order.REFERENCE) || [];
    const multiboxItems = multiboxDataMap.get(order.REFERENCE) || [];
    const branch        = branchDataMap.get(order.BRANCH);
    const awb           = order.AWB_NUMBER || order.REFERENCE;
    const pieces        = multiboxItems.length > 0 ? multiboxItems.length : (order.PIECS || 1);
    const layout     = window._labelLayout || '4up-portrait';
    const isPortrait = layout === '4up-portrait';

    const pageStyle = `<style>
        @page label-page{size:A4 ${isPortrait?'portrait':'landscape'};margin:8mm;}
        @page doc-page{size:A4 portrait;margin:8mm;}
        .label-wrapper{width:${isPortrait?'48.5%':'49%'};max-width:${isPortrait?'48.5%':'49%'}!important;border:1px solid #000!important;box-shadow:none!important;margin:0;padding:0;box-sizing:border-box;page-break-inside:avoid;
            height:${isPortrait?'136mm':'192mm'}!important;display:flex;flex-direction:column;overflow:hidden;}
        ${isPortrait ? `
        .label-logo{font-size:13px!important;}
        .label-cell{padding:2px 4px!important;font-size:10px!important;}
        .label-row:nth-child(1) .label-cell{font-size:10px!important;}
        .label-row:nth-child(2) .label-cell{font-size:11px!important;}
        .font-xxl{font-size:18px!important;}
        .label-header-sm{font-size:8px!important;}
        .barcode-container{padding:2px 6px!important;}
        .barcode-container svg{height:55px!important;width:100%!important;}
        .barcode-number{font-size:12px!important;letter-spacing:1px!important;}
        .label-table td,.label-table th{padding:1px 3px!important;font-size:9px!important;}
        .consignee-details div:nth-child(2){font-size:20px!important;}
        .consignee-details div:nth-child(3){font-size:14px!important;}
        .consignee-details div:nth-child(4){font-size:14px!important;}
        ` : ''}
        .label-section{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;align-content:flex-start;row-gap:${isPortrait?'6mm':'0'};column-gap:0;page:label-page;}
        .receipt-wrapper,.ps-wrapper{page-break-before:always;break-before:always;page:doc-page;}</style>`;

    let labelHtml = pageStyle + getLabelStyles() + '<div class="label-section">';
    if (multiboxItems.length > 0) {
        for (let i = 0; i < pieces; i++) { labelHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'box', index:i }); }
        labelHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'summary' });
    } else {
        labelHtml += buildLabel(order, cnor, cnee, products, [], { type:'box', index:0 });
    }
    labelHtml += '</div>';

    const combined = labelHtml
        + buildReceipt(order, cnor, cnee, products, branch)
        + buildPOD(order, cnor, cnee, products, branch)
        + buildOfficeCopy(order, cnor, cnee, products, branch)
        + buildDocsAndBox(order, cnor, cnee, products, multiboxItems);

    _openInNewTab(`All Docs - ${awb}`, combined);
}

function buildDocsAndBox(order, cnor, cnee, products, multiboxItems) {
    products = Array.isArray(products) && products.length ? products : (order.products || []);
    multiboxItems = Array.isArray(multiboxItems) && multiboxItems.length ? multiboxItems : (order.multibox || order.boxes || []);
    const rawAwb      = order.AWB_NUMBER || order.REFERENCE || 'N/A';
    const ref         = _esc(order.REFERENCE || 'N/A');
    const awb         = _esc(rawAwb);
    const orderDate   = _esc(fmtDate(order.ORDER_DATE, 'date'));
    const carrierName = _esc(order.CARRIER || 'N/A');
    const modeRecord  = modesDataMap.get(order.MODE);
    const modeName    = _esc((typeof modeRecord === 'string' ? modeRecord : (modeRecord?.MODE || modeRecord?.NAME)) || order.MODE || 'N/A');
    const weight      = parseFloat(order.WEIGHT || 0).toFixed(2);
    const pieces      = _esc(multiboxItems.length || order.PIECS || 1);
    const payMode     = _esc(_psPayMode(order));
    const branchCode  = _esc(order.BRANCH || 'MAIN');
    const routeText   = _esc(`${cnor?.CITY || 'Origin'} -> ${cnee?.CITY || 'Dest'}${cnee?.PINCODE ? ' (' + cnee.PINCODE + ')' : ''}`);
    const printedAt   = _esc(_psFmtNow());

    const cnorName   = _esc(cnor?.NAME || 'N/A');
    const cnorAddr   = _psPartyAddr(cnor);
    const cnorMobile = _esc(cnor?.MOBILE || 'N/A');
    const cnorExtra  = [cnor?.GSTIN ? `<b>GSTIN:</b> ${_esc(cnor.GSTIN)}` : '', cnor?.EMAIL ? `<b>Email:</b> ${_esc(cnor.EMAIL)}` : ''].filter(Boolean).join(' · ');
    const cneeName   = _esc(cnee?.NAME || 'N/A');
    const cneeAddr   = _psPartyAddr(cnee);
    const cneeMobile = _esc(cnee?.MOBILE || 'N/A');
    const cneeExtra  = [cnee?.GSTIN ? `<b>GSTIN:</b> ${_esc(cnee.GSTIN)}` : '', cnee?.EMAIL ? `<b>Email:</b> ${_esc(cnee.EMAIL)}` : ''].filter(Boolean).join(' · ');

    // Products table
    const isDec = products.length > 0 && products[0].DOC_TYPE === 'DEC';
    let totalAmt = 0, prodRows = '';
    products.forEach((p, i) => {
        const amt = parseFloat(p.AMOUNT || 0); totalAmt += amt;
        prodRows += `<tr>
            <td class="tc">${i+1}</td>
            <td>${_esc(p.PRODUCT||'N/A')}</td>
            <td class="tc">${_esc(p.DOC_NUMBER||'N/A')}</td>
            ${!isDec ? `<td class="tc">${_esc(p.DOC_TYPE||'N/A')}</td>
            <td class="tc">${_esc(p.EWAY_IF||'N/A')}</td>` : ''}
            <td class="tr"><b>${amt.toFixed(2)}</b></td>
        </tr>`;
    });
    if (!prodRows) prodRows = `<tr><td colspan="${isDec ? 4 : 6}" class="tc" style="padding:10px;color:#666;">No product data.</td></tr>`;

    // Multibox table
    let totalWt = 0, totalVolWt = 0, totalChgWt = 0, boxRows = '';
    multiboxItems.forEach((b, i) => {
        const wt = parseFloat(b.WEIGHT||0), chgWt = parseFloat(b.CHG_WT||0);
        const L = parseFloat(b.LENGTH||0), B = parseFloat(b.BREADTH||0), H = parseFloat(b.HIGHT||0);
        const volNum = L && B && H ? (L*B*H)/5000 : 0;
        totalWt += wt; totalVolWt += volNum; totalChgWt += chgWt;
        boxRows += `<tr>
            <td class="tc">${_esc(b.BOX_NUM||(i+1))}</td>
            <td class="tr">${wt.toFixed(2)}</td>
            <td class="tc">${L} × ${B} × ${H}</td>
            <td class="tr">${volNum > 0 ? volNum.toFixed(2) : 'N/A'}</td>
            <td class="tr"><b>${chgWt.toFixed(2)}</b></td>
        </tr>`;
    });

    const dispActual = multiboxItems.length > 0 ? totalWt.toFixed(2) : weight;
    const dispChg = multiboxItems.length > 0 ? totalChgWt.toFixed(2) : weight;

    const docTitle = isDec ? 'DELIVERY CHALLAN' : 'PACKING SLIP';
    const docTag = isDec ? 'DECLARATION' : 'ORIGINAL COPY';

    const combined = `${getPackingSlipStyles()}
    <div class="ps-wrapper">
      <table class="ps-page-tbl">
        <thead><tr><td>
          <div class="ps-page-hdr-inner">
            <div class="ps-hdr-bc" style="width:290px;min-width:220px;flex-shrink:0;">
              ${buildCode128Svg(rawAwb, 'docs-box-barcode').replace('<svg ', '<svg style="display:block;width:290px;height:58px;" ')}
            </div>
            <div class="ps-page-hdr-meta">
              <div class="ps-page-hdr-title">${docTitle}</div>
              <b>AWB:</b> ${awb} &nbsp;|&nbsp; <b>Ref:</b> ${ref}<br>
              <b>Date:</b> ${orderDate} &nbsp;|&nbsp; (${docTag}) &nbsp;|&nbsp; Printed: ${printedAt}
            </div>
          </div>
        </td></tr></thead>
        <tfoot><tr><td>
          <div class="ps-page-ftr-inner">
            <span>AWB: ${awb} · Ref: ${ref}</span>
            <span>This is a Computer Generated Document</span>
            <span>Branch: ${branchCode}</span>
          </div>
        </td></tr></tfoot>
        <tbody><tr><td>
        <div class="ps-grid">
            <div class="ps-col-l">
                <div class="ps-party-blk ps-shipper">
                    <div class="lbl">From (Shipper)</div>
                    <div class="name">${cnorName}</div>
                    <div>${cnorAddr}</div>
                    <div class="extra"><b>Mob:</b> ${cnorMobile}${cnorExtra ? ' · ' + cnorExtra : ''}</div>
                </div>
                <div class="ps-party-blk ps-consignee">
                    <div class="lbl">To (Consignee)</div>
                    <div class="name">${cneeName}</div>
                    <div>${cneeAddr}</div>
                    <div class="extra"><b>Mob:</b> ${cneeMobile}${cneeExtra ? ' · ' + cneeExtra : ''}</div>
                </div>
            </div>
            <div class="ps-col-r">
                <table class="ps-meta-tbl">
                    <tr>
                        <td class="mc"><b>AWB No.</b><br><b>${awb}</b></td>
                        <td><b>Date</b><br><b>${orderDate}</b></td>
                    </tr>
                    <tr>
                        <td class="mc"><b>Ref No.</b><br>${ref}</td>
                        <td><b>Payment Mode</b><br>${payMode}</td>
                    </tr>
                    <tr>
                        <td class="mc"><b>Pieces</b><br>${pieces}</td>
                        <td><b>Weight (kg)</b><br>${weight}</td>
                    </tr>
                    <tr>
                        <td class="mc"><b>Carrier / Mode</b><br>${carrierName} / ${modeName}</td>
                        <td><b>Branch</b><br>${branchCode}</td>
                    </tr>
                    <tr>
                        <td class="mc"><b>Route</b><br>${routeText}</td>
                        <td><b>Vehicle / Run Sheet</b><br>______________</td>
                    </tr>
                </table>
            </div>
        </div>
        <div class="ps-body">
            ${products.length > 0 ? `
            <div class="ps-sec-title">Item / Product Details</div>
            <table class="ps-table">
                <thead><tr>
                    <th class="tc" style="width:32px;">Sr</th>
                    <th>Product / Description</th>
                    <th class="tc">${isDec ? 'NOS / Qty' : 'Doc No'}</th>
                    ${!isDec ? '<th class="tc">Doc Type</th><th class="tc">E-Way Bill</th>' : ''}
                    <th class="tr" style="width:100px;">Amount (&#8377;)</th>
                </tr></thead>
                <tbody>${prodRows}</tbody>
                <tfoot><tr class="ps-totals">
                    <td colspan="${isDec ? 3 : 5}" class="tr">TOTAL (${products.length} item${products.length!==1?'s':''})</td>
                    <td class="tr">&#8377;${totalAmt.toFixed(2)}</td>
                </tr></tfoot>
            </table>` : ''}
            <div class="ps-sec-title">Box / Dimension Details</div>
            <table class="ps-table">
                <thead><tr>
                    <th class="tc" style="width:65px;">Box #</th>
                    <th class="tr">Weight (kg)</th>
                    <th class="tc">L × B × H (cm)</th>
                    <th class="tr">Vol. Wt (kg)</th>
                    <th class="tr">Chg. Wt (kg)</th>
                </tr></thead>
                <tbody>${boxRows || `<tr><td colspan="5" class="tc" style="padding:8px;color:#666;">No box / dimension data (Order Wt: ${weight} kg)</td></tr>`}</tbody>
                <tfoot><tr class="ps-totals">
                    <td class="tc">TOTAL (${multiboxItems.length || pieces})</td>
                    <td class="tr">${dispActual}</td>
                    <td class="tc">—</td>
                    <td class="tr">${totalVolWt.toFixed(2)}</td>
                    <td class="tr">${dispChg}</td>
                </tr></tfoot>
            </table>
        </div>
        </td></tr>
        <tr class="ps-bottom-row"><td>
        <div class="ps-bottom">
            <div class="ps-summary-bar">
                <div class="ps-words"><b>Declared Value (in words):</b> INR Indian Rupees ${_esc(_psNumToWords(totalAmt))} Only</div>
                <div class="ps-wt-sum">
                    <div><div class="lbl">Actual Wt</div><div class="val">${dispActual} kg</div></div>
                    <div><div class="lbl">Vol. Wt</div><div class="val">${totalVolWt.toFixed(2)} kg</div></div>
                    <div><div class="lbl">Charged Wt</div><div class="val">${dispChg} kg</div></div>
                </div>
            </div>
            ${_psChecklistHtml()}
            ${isDec ? `
            <div class="ps-decl-box">
                <div class="lbl">Declaration &amp; Liability Waiver</div>
                1. I/We hereby declare that the contents described above are true, correct and complete to the best of my/our knowledge.
                2. The shipment does not contain any Dangerous Goods (DGR) as classified under IATA Dangerous Goods Regulations, IMDG Code, or any applicable transport regulations.
                3. The shipment does not contain any prohibited, restricted, or hazardous materials including but not limited to explosives, flammable liquids/solids, oxidizers, toxic substances, radioactive materials, or corrosives.
                4. The sender takes full responsibility for the accuracy of the declared contents and value. The carrier shall not be held liable for any loss, damage, or penalty arising from incorrect, incomplete, or false declaration.
                5. In case of any violation of DGR/IATA regulations, the sender shall bear all costs, fines, penalties, and legal consequences.
                6. The carrier reserves the right to inspect the shipment at any point and refuse carriage if contents are found inconsistent with this declaration.
            </div>` : ''}
            <div class="ps-sig">
                ${isDec ? `
                <div class="ps-sig-box">
                    <div>By signing, the sender agrees to the above declaration and liability waiver.</div>
                    <div class="ps-sig-line">Sender's Signature &amp; Date</div>
                </div>
                <div class="ps-sig-box" style="text-align:center;">
                    <div style="font-size:9px;color:#555;">Received in Good Condition</div>
                    <div class="ps-sig-line">Receiver's Sign &amp; Stamp</div>
                </div>
                <div class="ps-sig-box" style="text-align:right;">
                    <div style="font-size:9.5px;">for <b>${carrierName}</b></div>
                    <div class="ps-sig-line">Checked By / Auth. Signatory</div>
                </div>` : `
                <div class="ps-sig-box">
                    <div><b>Declaration:</b> Verified box contents and weight details for dispatch.</div>
                    <div class="ps-sig-line">Packed By (Name / Sign / Time)</div>
                </div>
                <div class="ps-sig-box" style="text-align:center;">
                    <div style="font-size:9px;color:#555;">Received in Good Condition</div>
                    <div class="ps-sig-line">Receiver's Sign &amp; Stamp</div>
                </div>
                <div class="ps-sig-box" style="text-align:right;">
                    <div style="font-size:9.5px;">for <b>${cnorName}</b></div>
                    <div class="ps-sig-line">Checked By / Auth. Signatory</div>
                </div>`}
            </div>
        </div>
        </td></tr></tbody>
      </table>
    </div>`;

    return combined;
}

function printSelectedShipmentDocsAndBox() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor          = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee          = b2b2cDataMap.get(order.CONSIGNEE);
    const products      = productDataMap.get(order.REFERENCE) || [];
    const multiboxItems = multiboxDataMap.get(order.REFERENCE) || [];
    _openInNewTab(`Docs+Box - ${order.AWB_NUMBER||order.REFERENCE}`, buildDocsAndBox(order, cnor, cnee, products, multiboxItems));
}

// --- DOWNLOAD FUNCTIONS ---
function downloadSelectedShipmentLabel() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor         = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee         = b2b2cDataMap.get(order.CONSIGNEE);
    const products     = productDataMap.get(order.REFERENCE) || [];
    const multiboxItems = multiboxDataMap.get(order.REFERENCE) || [];
    const awb          = order.AWB_NUMBER || order.REFERENCE;
    const pieces       = multiboxItems.length > 0 ? multiboxItems.length : (order.PIECS || 1);
    const layoutSelect = document.getElementById('label-print-layout');
    const layout       = layoutSelect ? layoutSelect.value : '4up-portrait';
    const isPortrait   = layout === '4up-portrait';
    const pageStyle    = `<style>@page{size:A4 ${isPortrait?'portrait':'landscape'};margin:8mm;}
        body{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;align-content:flex-start;row-gap:${isPortrait?'6mm':'0'};column-gap:0;margin:0;padding:0;}
        .label-wrapper{width:${isPortrait?'48.5%':'49%'};max-width:${isPortrait?'48.5%':'49%'}!important;border:1px solid #000!important;box-shadow:none!important;margin:0;padding:0;box-sizing:border-box;page-break-inside:avoid;
            height:${isPortrait?'136mm':'192mm'}!important;display:flex;flex-direction:column;overflow:hidden;}</style>`;
    let bodyHtml = pageStyle + getLabelStyles();
    if (multiboxItems.length > 0) {
        for (let i = 0; i < pieces; i++) bodyHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'box', index:i });
        bodyHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'summary' });
    } else {
        bodyHtml += buildLabel(order, cnor, cnee, products, [], { type:'box', index:0 });
    }
    _downloadDoc(`Label - ${awb}`, bodyHtml);
}

function downloadSelectedShipmentReceipt() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor  = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee  = b2b2cDataMap.get(order.CONSIGNEE);
    const branch = branchDataMap.get(order.BRANCH);
    _downloadDoc(`Receipt - ${order.AWB_NUMBER||order.REFERENCE}`, buildReceipt(order, cnor, cnee, productDataMap.get(order.REFERENCE)||[], branch));
}

function downloadSelectedShipmentPOD() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor  = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee  = b2b2cDataMap.get(order.CONSIGNEE);
    const branch = branchDataMap.get(order.BRANCH);
    _downloadDoc(`POD - ${order.AWB_NUMBER||order.REFERENCE}`, buildPOD(order, cnor, cnee, productDataMap.get(order.REFERENCE)||[], branch));
}

function downloadSelectedShipmentOfficeCopy() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor  = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee  = b2b2cDataMap.get(order.CONSIGNEE);
    const branch = branchDataMap.get(order.BRANCH);
    _downloadDoc(`OfficeCopy - ${order.AWB_NUMBER||order.REFERENCE}`, buildOfficeCopy(order, cnor, cnee, productDataMap.get(order.REFERENCE)||[], branch));
}

function downloadSelectedShipmentDocsAndBox() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor         = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee         = b2b2cDataMap.get(order.CONSIGNEE);
    const products     = productDataMap.get(order.REFERENCE) || [];
    const multiboxItems = multiboxDataMap.get(order.REFERENCE) || [];
    _downloadDoc(`DocsAndBox - ${order.AWB_NUMBER||order.REFERENCE}`, buildDocsAndBox(order, cnor, cnee, products, multiboxItems));
}

function downloadSelectedShipmentAll() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor          = b2b2cDataMap.get(order.CONSIGNOR);
    const cnee          = b2b2cDataMap.get(order.CONSIGNEE);
    const products      = productDataMap.get(order.REFERENCE) || [];
    const multiboxItems = multiboxDataMap.get(order.REFERENCE) || [];
    const branch        = branchDataMap.get(order.BRANCH);
    const awb           = order.AWB_NUMBER || order.REFERENCE;
    const pieces        = multiboxItems.length > 0 ? multiboxItems.length : (order.PIECS || 1);
    const layout     = window._labelLayout || '4up-portrait';
    const isPortrait = layout === '4up-portrait';

    const pageStyle = `<style>
        @page label-page{size:A4 ${isPortrait?'portrait':'landscape'};margin:8mm;}
        @page doc-page{size:A4 portrait;margin:8mm;}
        .label-wrapper{width:${isPortrait?'48.5%':'49%'};max-width:${isPortrait?'48.5%':'49%'}!important;border:1px solid #000!important;box-shadow:none!important;margin:0;padding:0;box-sizing:border-box;page-break-inside:avoid;
            height:${isPortrait?'136mm':'192mm'}!important;display:flex;flex-direction:column;overflow:hidden;}
        ${isPortrait ? `
        .label-logo{font-size:13px!important;}
        .label-cell{padding:2px 4px!important;font-size:10px!important;}
        .label-row:nth-child(1) .label-cell{font-size:10px!important;}
        .label-row:nth-child(2) .label-cell{font-size:11px!important;}
        .font-xxl{font-size:18px!important;}
        .label-header-sm{font-size:8px!important;}
        .barcode-container{padding:2px 6px!important;}
        .barcode-container svg{height:55px!important;width:100%!important;}
        .barcode-number{font-size:12px!important;letter-spacing:1px!important;}
        .label-table td,.label-table th{padding:1px 3px!important;font-size:9px!important;}
        .consignee-details div:nth-child(2){font-size:20px!important;}
        .consignee-details div:nth-child(3){font-size:14px!important;}
        .consignee-details div:nth-child(4){font-size:14px!important;}
        ` : ''}
        .label-section{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;align-content:flex-start;row-gap:${isPortrait?'6mm':'0'};column-gap:0;page:label-page;}
        .receipt-wrapper,.ps-wrapper{page-break-before:always;break-before:always;page:doc-page;}</style>`;

    let labelHtml = pageStyle + getLabelStyles() + '<div class="label-section">';
    if (multiboxItems.length > 0) {
        for (let i = 0; i < pieces; i++) labelHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'box', index:i });
        labelHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'summary' });
    } else {
        labelHtml += buildLabel(order, cnor, cnee, products, [], { type:'box', index:0 });
    }
    labelHtml += '</div>';

    const combined = labelHtml
        + buildReceipt(order, cnor, cnee, products, branch)
        + buildPOD(order, cnor, cnee, products, branch)
        + buildOfficeCopy(order, cnor, cnee, products, branch)
        + buildDocsAndBox(order, cnor, cnee, products, multiboxItems);

    _downloadDoc(`AllDocs - ${awb}`, combined);
}

// --- MAIL WITH ATTACHMENT FUNCTIONS ---
function mailSelectedShipmentLabel() {
    const order = _getSelectedOrder(); if (!order) return;
    const cnor = b2b2cDataMap.get(order.CONSIGNOR), cnee = b2b2cDataMap.get(order.CONSIGNEE);
    const products = productDataMap.get(order.REFERENCE) || [], multiboxItems = multiboxDataMap.get(order.REFERENCE) || [];
    const awb = order.AWB_NUMBER || order.REFERENCE, pieces = multiboxItems.length > 0 ? multiboxItems.length : (order.PIECS || 1);
    const layout = window._labelLayout || '4up-portrait';
    const isPortrait = layout === '4up-portrait';
    const pageStyle = `<style>@page{size:A4 ${isPortrait?'portrait':'landscape'};margin:8mm;}body{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;align-content:flex-start;row-gap:${isPortrait?'6mm':'0'};column-gap:0;margin:0;padding:0;}.label-wrapper{width:${isPortrait?'48.5%':'49%'};max-width:${isPortrait?'48.5%':'49%'}!important;margin:0!important;align-self:flex-start!important;height:${isPortrait?'136mm':'192mm'}!important;}</style>`;
    let body = pageStyle + getLabelStyles();
    if (multiboxItems.length > 0) { for (let i=0;i<pieces;i++) body += buildLabel(order,cnor,cnee,products,multiboxItems,{type:'box',index:i}); body += buildLabel(order,cnor,cnee,products,multiboxItems,{type:'summary'}); }
    else body += buildLabel(order,cnor,cnee,products,[],{type:'box',index:0});
    mailSelectedShipment(_docToAttachment(`Label-${awb}`, body), { DOC_LABEL: 'Shipping Label' });
}

function mailSelectedShipmentReceipt() {
    const order = _getSelectedOrder(); if (!order) return;
    const awb = order.AWB_NUMBER || order.REFERENCE;
    mailSelectedShipment(_docToAttachment(`Receipt-${awb}`, buildReceipt(order, b2b2cDataMap.get(order.CONSIGNOR), b2b2cDataMap.get(order.CONSIGNEE), productDataMap.get(order.REFERENCE)||[], branchDataMap.get(order.BRANCH))), { DOC_LABEL: 'Receipt' });
}

function mailSelectedShipmentPOD() {
    const order = _getSelectedOrder(); if (!order) return;
    const awb = order.AWB_NUMBER || order.REFERENCE;
    mailSelectedShipment(_docToAttachment(`POD-${awb}`, buildPOD(order, b2b2cDataMap.get(order.CONSIGNOR), b2b2cDataMap.get(order.CONSIGNEE), productDataMap.get(order.REFERENCE)||[], branchDataMap.get(order.BRANCH))), { DOC_LABEL: 'Proof of Delivery' });
}

function mailSelectedShipmentOfficeCopy() {
    const order = _getSelectedOrder(); if (!order) return;
    const awb = order.AWB_NUMBER || order.REFERENCE;
    mailSelectedShipment(_docToAttachment(`OfficeCopy-${awb}`, buildOfficeCopy(order, b2b2cDataMap.get(order.CONSIGNOR), b2b2cDataMap.get(order.CONSIGNEE), productDataMap.get(order.REFERENCE)||[], branchDataMap.get(order.BRANCH))), { DOC_LABEL: 'Office Copy' });
}

function mailSelectedShipmentDocsAndBox() {
    const order = _getSelectedOrder(); if (!order) return;
    const awb = order.AWB_NUMBER || order.REFERENCE;
    mailSelectedShipment(_docToAttachment(`DocsAndBox-${awb}`, buildDocsAndBox(order, b2b2cDataMap.get(order.CONSIGNOR), b2b2cDataMap.get(order.CONSIGNEE), productDataMap.get(order.REFERENCE)||[], multiboxDataMap.get(order.REFERENCE)||[])), { DOC_LABEL: 'Docs & Box Labels' });
}

// ============================================================================
// React Native port helpers (pure HTML builders + web-open/download + attachment)
// ============================================================================

// Builds the HTML body for ONE document type (web: printSelectedShipment* body).
// kind: 'Label' | 'Receipt' | 'POD' | 'OfficeCopy' | 'DocsAndBox' | 'Docs' | 'Multibox'
export function buildSingleDocHtml(kind, order, ctx = {}) {
    const cnor = ctx.cnor;
    const cnee = ctx.cnee;
    const products = ctx.products || [];
    const multiboxItems = ctx.multiboxItems || [];
    const branch = ctx.branch;
    const layout = ctx.layout || _getLabelLayout();
    const isPortrait = layout === '4up-portrait';
    const awb = order.AWB_NUMBER || order.REFERENCE;
    const pieces = multiboxItems.length > 0 ? multiboxItems.length : (order.PIECS || 1);
    const k = String(kind || '').toLowerCase();

    if (k === 'label' || k === 'labels') {
        const pageStyle = `<style>@page{size:A4 ${isPortrait?'portrait':'landscape'};margin:8mm;}
        body{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;align-content:flex-start;row-gap:${isPortrait?'6mm':'0'};column-gap:0;margin:0;padding:0;}
        .label-wrapper{width:${isPortrait?'48.5%':'49%'};max-width:${isPortrait?'48.5%':'49%'}!important;border:1px solid #000!important;box-shadow:none!important;margin:0;padding:0;box-sizing:border-box;page-break-inside:avoid;
            height:${isPortrait?'136mm':'192mm'}!important;display:flex;flex-direction:column;overflow:hidden;}
        ${isPortrait ? `
        .label-logo{font-size:13px!important;}
        .label-cell{padding:2px 4px!important;font-size:10px!important;}
        .label-row:nth-child(1) .label-cell{font-size:10px!important;}
        .label-row:nth-child(2) .label-cell{font-size:11px!important;}
        .font-xxl{font-size:18px!important;}
        .label-header-sm{font-size:8px!important;}
        .barcode-container{padding:2px 6px!important;}
        .barcode-container svg{height:55px!important;width:100%!important;}
        .barcode-number{font-size:12px!important;letter-spacing:1px!important;}
        .label-table td,.label-table th{padding:1px 3px!important;font-size:9px!important;}
        .consignee-details div:nth-child(2){font-size:20px!important;}
        .consignee-details div:nth-child(3){font-size:14px!important;}
        .consignee-details div:nth-child(4){font-size:14px!important;}
        ` : ''}
    </style>`;
        let bodyHtml = pageStyle + getLabelStyles();
        if (multiboxItems.length > 0) {
            for (let i = 0; i < pieces; i++) bodyHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'box', index:i });
            bodyHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'summary' });
        } else {
            bodyHtml += buildLabel(order, cnor, cnee, products, [], { type:'box', index:0 });
        }
        return bodyHtml;
    }
    if (k === 'receipt')    return buildReceipt(order, cnor, cnee, products, branch);
    if (k === 'pod')        return buildPOD(order, cnor, cnee, products, branch);
    if (k === 'officecopy') return buildOfficeCopy(order, cnor, cnee, products, branch);
    if (k === 'docsandbox' || k === 'docs+box') return buildDocsAndBox(order, cnor, cnee, products, multiboxItems);
    if (k === 'docs')       return buildDocs(order, cnor, cnee, products);
    if (k === 'multibox')   return buildMultibox(order, cnor, cnee, products, multiboxItems);
    return buildReceipt(order, cnor, cnee, products, branch);
}

// Combined "All Docs" body (web: printSelectedShipmentAll)
export function buildAllDocsHtml(order, ctx = {}) {
    const cnor = ctx.cnor;
    const cnee = ctx.cnee;
    const products = ctx.products || [];
    const multiboxItems = ctx.multiboxItems || [];
    const branch = ctx.branch;
    const layout = ctx.layout || _getLabelLayout();
    const isPortrait = layout === '4up-portrait';
    const awb = order.AWB_NUMBER || order.REFERENCE;
    const pieces = multiboxItems.length > 0 ? multiboxItems.length : (order.PIECS || 1);

    const pageStyle = `<style>
        @page label-page{size:A4 ${isPortrait?'portrait':'landscape'};margin:8mm;}
        @page doc-page{size:A4 portrait;margin:8mm;}
        .label-wrapper{width:${isPortrait?'48.5%':'49%'};max-width:${isPortrait?'48.5%':'49%'}!important;border:1px solid #000!important;box-shadow:none!important;margin:0;padding:0;box-sizing:border-box;page-break-inside:avoid;
            height:${isPortrait?'136mm':'192mm'}!important;display:flex;flex-direction:column;overflow:hidden;}
        ${isPortrait ? `
        .label-logo{font-size:13px!important;}
        .label-cell{padding:2px 4px!important;font-size:10px!important;}
        .label-row:nth-child(1) .label-cell{font-size:10px!important;}
        .label-row:nth-child(2) .label-cell{font-size:11px!important;}
        .font-xxl{font-size:18px!important;}
        .label-header-sm{font-size:8px!important;}
        .barcode-container{padding:2px 6px!important;}
        .barcode-container svg{height:55px!important;width:100%!important;}
        .barcode-number{font-size:12px!important;letter-spacing:1px!important;}
        .label-table td,.label-table th{padding:1px 3px!important;font-size:9px!important;}
        .consignee-details div:nth-child(2){font-size:20px!important;}
        .consignee-details div:nth-child(3){font-size:14px!important;}
        .consignee-details div:nth-child(4){font-size:14px!important;}
        ` : ''}
        .label-section{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;align-content:flex-start;row-gap:${isPortrait?'6mm':'0'};column-gap:0;page:label-page;}
        .receipt-wrapper,.ps-wrapper{page-break-before:always;break-before:always;page:doc-page;}</style>`;

    let labelHtml = pageStyle + getLabelStyles() + '<div class="label-section">';
    if (multiboxItems.length > 0) {
        for (let i = 0; i < pieces; i++) labelHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'box', index:i });
        labelHtml += buildLabel(order, cnor, cnee, products, multiboxItems, { type:'summary' });
    } else {
        labelHtml += buildLabel(order, cnor, cnee, products, [], { type:'box', index:0 });
    }
    labelHtml += '</div>';

    return labelHtml
        + buildReceipt(order, cnor, cnee, products, branch)
        + buildPOD(order, cnor, cnee, products, branch)
        + buildOfficeCopy(order, cnor, cnee, products, branch)
        + buildDocsAndBox(order, cnor, cnee, products, multiboxItems);
}

// Barcode renderer script (web: _openInNewTab/_downloadDoc inline block).
// Injected into the full HTML doc; gracefully no-ops if JsBarcode is unavailable.
function _barcodeScript() {
    let jsSrc = '';
    try { jsSrc = getJsBarcodeSrc(); } catch (_) { jsSrc = ''; }
    return `\n<script src="${jsSrc}"><\/script>\n<script>\n    window.addEventListener('load', function() {\n        document.querySelectorAll('svg.barcode-svg[data-value]').forEach(function(el) {\n            try {\n                var val = el.getAttribute('data-value');\n                if (val && typeof JsBarcode !== 'undefined') JsBarcode(el, val, { format:'CODE128', displayValue:true, fontSize:14, margin:5, height:40, width:2 });\n            } catch(e) { console.error('Barcode error:', e); }\n        });\n    });\n<\/script>`;
}

function _wrapFullDoc(title, bodyHtml) {
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${title}</title>\n        <style>body{margin:0;padding:1rem;background:#f3f4f6;} @media print{body{padding:0;background:#fff;}}</style>\n    </head><body>${bodyHtml}${_barcodeScript()}</body></html>`;
}

// UTF-8-safe base64 (Hermes/web both have btoa, but be defensive for Indian-char names)
function _utf8Bytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
            const c2 = str.charCodeAt(i + 1);
            if (c2 >= 0xdc00 && c2 <= 0xdfff) {
                const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00); i++;
                out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
            } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        }
        else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
}

function _toBase64(str) {
    if (typeof btoa === 'function') {
        try { return btoa(unescape(encodeURIComponent(str))); } catch (_) {}
    }
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const bytes = (typeof TextEncoder !== 'undefined') ? new TextEncoder().encode(str) : _utf8Bytes(str);
    let out = '', i = 0;
    for (; i < bytes.length; i += 3) {
        const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
        out += chars[b0 >> 2] + chars[((b0 & 3) << 4) | (b1 >> 4)]
            + (i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : '=')
            + (i + 2 < bytes.length ? chars[b2 & 63] : '=');
    }
    return out;
}

// Email attachment (web: _docToAttachment)
export function docToAttachment(title, bodyHtml) {
    const html = _wrapFullDoc(title, bodyHtml);
    return { b64: _toBase64(html), name: `${title}.html` };
}

// Web-only: open in a new tab (web: _openInNewTab)
export function openDocInNewTab(title, bodyHtml) {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const html = _wrapFullDoc(title, bodyHtml);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Web-only: trigger a .html download (web: _downloadDoc)
export function downloadDocBlob(title, bodyHtml) {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const html = _wrapFullDoc(title, bodyHtml);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${title}.html`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Wait for injected JsBarcode SVGs to rasterize before the PDF capture.
function _waitForBarcodes(doc, timeout = 4000) {
    const barcodes = doc.querySelectorAll('svg.barcode-svg[data-value]');
    if (!barcodes.length) return Promise.resolve();
    return new Promise((resolve) => {
        const started = Date.now();
        const tick = () => {
            const ready = Array.from(barcodes).every((el) => el.querySelector('rect,path,line') || el.children.length > 1);
            if (ready || Date.now() - started > timeout) resolve();
            else setTimeout(tick, 150);
        };
        setTimeout(tick, 400); // let the injected JsBarcode script execute first
    });
}

// Bundle a document into a single PDF via the shared global util (utils/pdf.js):
//   native  → expo-print printToFileAsync + OS save/share sheet
//   web     → hidden-iframe html2pdf render + .pdf browser download
// The document keeps its print wrapper (barcode script included) and waits for
// barcodes before capture; if the web PDF path fails it degrades to the plain
// .html download so the user always gets the document.
export async function downloadDocAsPdf(title, bodyHtml) {
    return bundleHtmlAsPdf({
        title,
        html: bodyHtml,
        fullHtml: _wrapFullDoc(title, bodyHtml),
        onReady: (frameDoc) => _waitForBarcodes(frameDoc),
        onFallback: () => downloadDocBlob(title, bodyHtml),
    });
}

export {
    formatCarrierName,
    getLabelStyles,
    getReceiptStyles,
    getPackingSlipStyles,
    _esc,
    buildLabel,
    buildReceipt,
    buildPOD,
    buildOfficeCopy,
    buildDocs,
    buildMultibox,
    buildDocsAndBox,
};

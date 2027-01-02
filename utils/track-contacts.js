// ============================================================================
// track-contacts.js — Extract & classify branch/ops/mgr/agent phone numbers
// from tracking movements (Trackon, Airways, Jetline, etc.).
// Handles shared STD prefixes (e.g. 011-71859635/47022884) and classifies
// Indian Mobile vs Landline using STD/state codes.
// ============================================================================

const IGNORED_TAILS = new Set(['8448011011']);

const STD_CODES = new Set([
  // Metros (2-digit)
  '11', '22', '33', '40', '44', '79', '80', '20',
  // Tier-1 / State Capitals & Major Hubs (3-digit)
  '120', '121', '124', '129', '135', '141', '145', '161', '172', '175', '181', '183', '191', '194',
  '240', '241', '250', '253', '261', '265', '278', '281', '291', '294',
  '326', '343', '353', '361', '364', '370', '373', '381', '385', '389',
  '413', '416', '422', '427', '431', '452', '462', '471', '474', '481', '484', '487', '495',
  '512', '522', '532', '542', '551', '562', '581', '591', '594', '595',
  '612', '621', '641', '651', '657', '671', '674', '680',
  '712', '721', '731', '755', '761', '771', '788', '790',
  '821', '824', '831', '832', '836', '863', '866', '870', '891',
  // Common 4-digit STD hubs
  '1332', '1334', '1364', '1374', '1376', '1382', '1384', '1423', '1592', '1672', '1824',
  '2332', '2422', '2562', '2642', '2742', '2822', '5482', '5732', '5942', '5946', '5947', '5949',
  '6312', '6542', '7472', '7512', '7622', '7752', '8192', '8252', '8392',
]);

const _digitsOnly = (v) => String(v || '').replace(/\D/g, '');

function _detectStdPrefix(rawDigits) {
  let d = rawDigits;
  if (d.startsWith('91') && d.length > 10) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  for (const len of [4, 3, 2]) {
    const p = d.slice(0, len);
    if (STD_CODES.has(p) && d.length - len >= 6 && d.length - len <= 8) return p;
  }
  return '';
}

export function classifyIndianPhone(raw, inheritedStd = '') {
  let d = _digitsOnly(raw);
  if (!d || d.length < 6) return null;

  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);

  if (d.length === 10 && /^[6-9]/.test(d)) {
    if (IGNORED_TAILS.has(d)) return null;
    return {
      phone: `+91${d}`,
      waNumber: `91${d}`,
      display: `${d.slice(0, 5)} ${d.slice(5)}`,
      type: 'mobile',
      std: '',
    };
  }

  const std = _detectStdPrefix(String(raw || '').startsWith('0') ? d : (d.length >= 10 ? d : ''));
  if (std) {
    const sub = d.slice(std.length);
    if (sub.length >= 6 && sub.length <= 8) {
      const full = `0${std}${sub}`;
      if (IGNORED_TAILS.has(full.slice(-10))) return null;
      return {
        phone: full,
        waNumber: '',
        display: `0${std}-${sub}`,
        type: 'landline',
        std,
      };
    }
  }

  const inh = _digitsOnly(inheritedStd).replace(/^0+/, '');
  if (inh && d.length >= 6 && d.length <= 8) {
    const full = `0${inh}${d}`;
    if (IGNORED_TAILS.has(full.slice(-10))) return null;
    return {
      phone: full,
      waNumber: '',
      display: `0${inh}-${d}`,
      type: 'landline',
      std: inh,
    };
  }

  return null;
}

function _extractPhonesFromText(text) {
  const s = String(text || '');
  const tokens = s.match(/(?:\+?91[\s\-]?)?(?:0\d{2,4}[\s\-]?\d{6,8}|[6-9]\d{4}[\s\-]?\d{5}|\b\d{6,8}\b)/g) || [];
  const out = [];
  let lastStd = '';
  for (const tok of tokens) {
    const info = classifyIndianPhone(tok, lastStd);
    if (!info) continue;
    const rawD = _digitsOnly(tok);
    if (info.type === 'landline' && rawD.length === 6 && !lastStd) continue;
    if (info.std) lastStd = info.std;
    out.push(info);
  }
  return out;
}

function _parseTrackonStructured(locStr, fallbackBranch = '') {
  const results = [];
  const branchPart = fallbackBranch || locStr.split(' - ')[0].trim();
  const roleRe = /(Ops|Mgr|Ph):\s*([A-Za-z.\s/]{0,28}?)\s*(\+?[\d][\d\s\-]{5,15}\d)/gi;
  let m;
  while ((m = roleRe.exec(locStr)) !== null) {
    const role = m[1].trim();
    const rawName = m[2].replace(/\s+/g, ' ').trim();
    const info = classifyIndianPhone(m[3]);
    if (!info) continue;
    const roleLabel = role.toLowerCase() === 'ph' ? 'Branch Office' : role;
    results.push({
      ...info,
      name: rawName ? `${rawName} (${roleLabel})` : roleLabel,
      branch: branchPart,
      location: branchPart,
    });
  }
  return results;
}

function _extractAirwaysBranch(text) {
  const s = String(text || '');
  const m = s.match(/AIRWAYS\s+(?:COURIER\s+)?([A-Z][A-Z\s()._&-]{1,36}?)(?=[-_ ]*0?\d{2,4}[-_ ]?\d{6,8}|\s*-\s*[6-9]\d{9}|$)/i);
  if (m) return `AIRWAYS ${m[1].replace(/[_\-\s]+$/, '').trim()}`;
  return s.replace(/[\d/+\-\s]{7,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
}

function _extractJetlineBranch(locStr) {
  const parts = String(locStr || '').split(',').map((x) => x.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    if (!/^\+?[\d\s\-]{6,}$/.test(parts[i])) {
      return `JETLINE ${parts[i]}`.slice(0, 40);
    }
  }
  return 'JETLINE BRANCH';
}

export function extractTrackingContacts(movements) {
  if (!Array.isArray(movements) || !movements.length) return [];
  const sorted = [...movements].sort((a, b) => Number(b.TIME_STAMP || b.time_stamp || 0) - Number(a.TIME_STAMP || a.time_stamp || 0));
  const seen = new Set();
  const out = [];

  const push = (item) => {
    if (!item || !item.phone) return;
    const key = item.type === 'mobile' ? item.waNumber : item.phone;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  };

  for (const m of sorted) {
    if (String(m.move_type || m.MOVE_TYPE || 'TRACK').toUpperCase() === 'SYSTEM') continue;
    const loc = String(m.location || m.LOCATION || '').trim();
    const act = String(m.activity || m.ACTIVITY || '').trim();

    if (/ - (Ops|Mgr|Ph):/i.test(loc)) {
      _parseTrackonStructured(loc).forEach(push);
    } else if (/JETLINE/i.test(loc)) {
      const br = _extractJetlineBranch(loc);
      _extractPhonesFromText(loc).forEach((info) => push({ ...info, name: 'Branch', branch: br, location: br }));
    } else if (/AIRWAYS/i.test(loc)) {
      const br = _extractAirwaysBranch(loc);
      _extractPhonesFromText(loc).forEach((info) => push({ ...info, name: 'Branch', branch: br, location: br }));
    } else if (loc) {
      const br = loc
        .replace(/[\d/+\-\s]{7,}/g, ' ')
        .replace(/\(\s*[,;/\-]*\s*\)/g, ' ')
        .replace(/[\s,;/\-]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40) || loc.slice(0, 40);
      _extractPhonesFromText(loc).forEach((info) => push({ ...info, name: 'Branch', branch: br, location: br }));
    }

    if (act) {
      const actBr = /AIRWAYS/i.test(act)
        ? _extractAirwaysBranch(act)
        : (loc.split(' - ')[0].trim().slice(0, 40) || 'Tracking Contact');
      if (/(Ops|Mgr|Ph):/i.test(act)) {
        _parseTrackonStructured(act, actBr).forEach(push);
      }
      _extractPhonesFromText(act).forEach((info) => push({ ...info, name: /Ph:/i.test(act) ? 'Agent' : 'Next Hub', branch: actBr, location: actBr }));
    }
  }
  return out;
}

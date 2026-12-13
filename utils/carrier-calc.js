// ============================================================================
// CARRIER-CALC.JS — Carrier Buy-Cost Calculation Engine (GENIE_WEB parity)
// ESM port of GENIE_WEB/utils/carrier_calc.js — same math, no window globals.
// Computes: BUY_FREIGHT, BUY_CN_COST, BUY_FUEL_DEV, BUY_VAS, OTHER_BUY_COST,
//           BUY_GST, TOTAL_BUY_COST from CARRIERS + RATES (TYPE === 'CARRIER').
// ============================================================================

    const MODE_SHORT_MAP = {
        E: 'E', EXPRESS: 'E',
        P: 'P', PREMIUM: 'P', PRO: 'P', SECURE: 'P', 'FAST TRACK': 'P',
        A: 'A', AIR: 'A', AIRLINE: 'A',
        S: 'S', SURFACE: 'S',
        R: 'R', RAILWAYS: 'R', TRAIN: 'R', RAJDHANI: 'R',
    };

    const NORTH_ZONES = new Set(['Z3', 'Z4', 'Z6']);

    function _parseJson(val, fallback = null) {
        if (val === null || val === undefined || val === '') return fallback;
        if (typeof val === 'object') return val;
        try { return JSON.parse(val); } catch { return fallback; }
    }

    function _num(v, def = 0) {
        const n = parseFloat(v);
        return isNaN(n) ? def : n;
    }

    function _round2(v) {
        return Math.round((Number(v) + Number.EPSILON) * 100) / 100;
    }

    function _normalizeModeShort(mode) {
        const key = String(mode || 'E').trim().toUpperCase();
        return MODE_SHORT_MAP[key] || (key ? key[0] : 'E');
    }

    function _getVolDivisor(carrier, modeShort, isNorth) {
        const divMap = _parseJson(isNorth ? carrier?.VOL_DIVISORS_NORTH : carrier?.VOL_DIVISORS, null)
            || _parseJson(carrier?.VOL_DIVISORS, {})
            || {};

        const candidatesByShort = {
            E: ['STD', 'EXPRESS', 'Express', 'E'],
            P: ['PRO', 'PREMIUM', 'Premium', 'STD', 'P'],
            A: ['AIR', 'AIRLINE', 'Airline', 'A'],
            S: ['SURFACE', 'Surface', 'STD', 'S'],
            R: ['RAJDHANI', 'RAILWAYS', 'Railways', 'SURFACE', 'R'],
        };

        for (const k of (candidatesByShort[modeShort] || ['STD'])) {
            if (divMap[k] && _num(divMap[k]) > 0) return _num(divMap[k]);
        }
        return 5000;
    }

    function _getMinWeight(carrier, modeShort) {
        const minMap = _parseJson(carrier?.RESP_MIN_WT, {}) || {};
        const candidatesByShort = {
            E: ['EXPRESS', 'Express', 'STD', 'E'],
            P: ['PREMIUM', 'Premium', 'PRO', 'P'],
            A: ['AIR', 'AIRLINE', 'Airline', 'A'],
            S: ['SURFACE', 'Surface', 'S'],
            R: ['RAJDHANI', 'RAILWAYS', 'Railways', 'R'],
        };
        for (const k of (candidatesByShort[modeShort] || [])) {
            if (minMap[k] && _num(minMap[k]) > 0) return _num(minMap[k]);
        }
        return 0;
    }

    function _buildCarrierRateMap(ratesData, carrierCode) {
        const map = {};
        if (!ratesData) return map;
        const list = Array.isArray(ratesData) ? ratesData : Object.values(ratesData);
        for (const r of list) {
            if (!r || !r.UID) continue;
            if (r.CODE !== carrierCode) continue;
            if (r.TYPE && r.TYPE !== 'CARRIER') continue;
            map[String(r.UID).trim()] = r;
        }
        return map;
    }

    function _evalSlabList(slabs, value) {
        if (!Array.isArray(slabs) || !slabs.length) return null;
        for (const item of slabs) {
            if (Array.isArray(item) && item.length >= 2) {
                const [upto, fee] = item;
                if (upto === null || upto === undefined || value <= _num(upto)) {
                    return _num(fee);
                }
            } else if (item && typeof item === 'object') {
                const upto = item.upto;
                const above = item.above;
                if (upto !== undefined && upto !== null && value <= _num(upto)) {
                    const pctFee = item.pct ? value * _num(item.pct) : 0;
                    return Math.max(_num(item.min, 0), pctFee, _num(item.fee, 0));
                }
                if (above !== undefined && value > _num(above)) {
                    const pctFee = item.pct ? value * _num(item.pct) : 0;
                    return Math.max(_num(item.min, 0), pctFee, _num(item.fee, 0));
                }
            }
        }
        return null;
    }

    function _resolveCnCost(carrier, modeShort, options) {
        const sticker = !!options.sticker;
        const extra = _parseJson(carrier?.EXTRA_SURCHARGES, {}) || {};

        if (modeShort === 'P') {
            return _num(sticker ? (carrier?.CN_PRO_STICKER ?? carrier?.CN_PRO) : carrier?.CN_PRO, 0);
        }
        if (options.intl) {
            return _num(sticker ? (carrier?.CN_INTL_STICKER ?? carrier?.CN_INTL) : carrier?.CN_INTL, 0);
        }
        if (options.cod || options.topay) {
            const vas = sticker ? (carrier?.CN_VAS_STICKER ?? carrier?.CN_VAS) : carrier?.CN_VAS;
            if (vas !== null && vas !== undefined && vas !== '') return _num(vas, 0);
        }
        if (modeShort === 'A' || modeShort === 'S' || modeShort === 'R') {
            const prax = sticker ? (carrier?.CN_PRAX_STICKER ?? carrier?.CN_PRAX) : carrier?.CN_PRAX;
            if (prax !== null && prax !== undefined && prax !== '') return _num(prax, 0);
        }
        if (options.nonExclusiveCp && !sticker && extra.non_exclusive_cn_std !== undefined) {
            return _num(extra.non_exclusive_cn_std, 0);
        }
        return _num(sticker ? (carrier?.CN_STD_STICKER ?? carrier?.CN_STD) : carrier?.CN_STD, 0);
    }

    function calculateCarrierBuyCost({
        carrierDetails = {},
        ratesData = {},
        mode = 'E',
        receiverZone = 'Z1',
        actualWeight = 0,
        boxes = null,
        declaredValue = 0,
        options = {},
    } = {}) {
        const code = carrierDetails.COMPANY_CODE || carrierDetails.CODE || '';
        const modeShort = _normalizeModeShort(mode);
        let zoneKey = String(receiverZone || 'Z1').trim().toUpperCase();
        if (/^\d+$/.test(zoneKey)) zoneKey = `Z${zoneKey}`;
        const isNorth = options.isNorth !== undefined ? !!options.isNorth : NORTH_ZONES.has(zoneKey);

        const volDivisor = _getVolDivisor(carrierDetails, modeShort, isNorth);
        const heavyRule = _parseJson(carrierDetails.HEAVY_PIECE_HANDLING, {}) || {};
        const extraRules = _parseJson(carrierDetails.EXTRA_SURCHARGES, {}) || {};
        const warnings = [];

        // 1. Compute box-level actual, volumetric & heavy-piece rules
        let totalActualWt = _num(actualWeight, 0);
        let totalVolWt = 0;
        let heavyPieceFee = 0;
        let doubleWeightFactor = 1;

        if (Array.isArray(boxes) && boxes.length > 0) {
            totalActualWt = 0;
            for (const b of boxes) {
                const bw = _num(b.actualWeight, 0);
                const l = _num(b.length, 0);
                const br = _num(b.breadth, 0);
                const h = _num(b.height, 0);
                const vw = (l > 0 && br > 0 && h > 0) ? (l * br * h) / volDivisor : 0;

                totalActualWt += bw;
                totalVolWt += vw;

                if (heavyRule.gt_kg && !heavyRule.gt_cm_double && bw > _num(heavyRule.gt_kg) && heavyRule.per_kg) {
                    heavyPieceFee += Math.ceil(bw) * _num(heavyRule.per_kg);
                }
                if (heavyRule.gt_kg_double && heavyRule.gt_cm_double && heavyRule.multiplier) {
                    const maxDim = Math.max(l, br, h);
                    if (bw > _num(heavyRule.gt_kg_double) && maxDim > _num(heavyRule.gt_cm_double)) {
                        doubleWeightFactor = Math.max(doubleWeightFactor, _num(heavyRule.multiplier, 1));
                    }
                }
                if (heavyRule.max_piece_kg && bw > _num(heavyRule.max_piece_kg)) {
                    warnings.push(`Piece weight ${bw} kg exceeds ${code} max limit (${heavyRule.max_piece_kg} kg)`);
                }
            }
        } else {
            if (heavyRule.gt_kg && !heavyRule.gt_cm_double && totalActualWt > _num(heavyRule.gt_kg) && heavyRule.per_kg) {
                heavyPieceFee += Math.ceil(totalActualWt) * _num(heavyRule.per_kg);
            }
            if (heavyRule.max_piece_kg && totalActualWt > _num(heavyRule.max_piece_kg)) {
                warnings.push(`Weight ${totalActualWt} kg exceeds ${code} max piece limit (${heavyRule.max_piece_kg} kg)`);
            }
        }

        let chgWt = Math.max(totalActualWt, totalVolWt) * doubleWeightFactor;
        const minWt = _getMinWeight(carrierDetails, modeShort);
        if (minWt > 0 && chgWt > 0 && chgWt < minWt) {
            chgWt = minWt;
        }

        // 2. Weight ceiling & rate lookup
        const rateMap = _buildCarrierRateMap(ratesData, code);
        const weightChange = _num(carrierDetails.WEIGHT_CHANGE ?? extraRules.weight_change, 0);
        let weightCeiling;
        if (modeShort === 'E' || modeShort === 'P') {
            if (chgWt <= 0.25) {
                weightCeiling = 0.25;
            } else if (weightChange > 0 && chgWt > weightChange) {
                weightCeiling = Math.ceil(chgWt);
            } else {
                weightCeiling = Math.ceil(chgWt * 2) / 2;
            }
        } else {
            weightCeiling = Math.ceil(chgWt);
        }

        let buyFreight = 0;
        let rateUid = '---';
        let appliedRate = null;
        let addRate = null;

        if (chgWt > 0 && code) {
            if (modeShort === 'E' || modeShort === 'P') {
                // Check if >= 3 kg and per-kg >3kg Premium slab exists (e.g. JetLineP3 / MarutiP3)
                const p3Row = rateMap[`${code}${modeShort}3`];
                if (modeShort === 'P' && chgWt >= 3 && p3Row && p3Row[zoneKey] != null) {
                    weightCeiling = Math.ceil(chgWt);
                    rateUid = `${code}${modeShort}3`;
                    appliedRate = _num(p3Row[zoneKey]);
                    buyFreight = weightCeiling * appliedRate;
                } else if (weightCeiling <= 0.25 && rateMap[`${code}${modeShort}0.25`]?.[zoneKey] != null) {
                    rateUid = `${code}${modeShort}0.25`;
                    appliedRate = _num(rateMap[rateUid][zoneKey]);
                    buyFreight = appliedRate;
                } else {
                    rateUid = `${code}${modeShort}0.5`;
                    const baseRow = rateMap[rateUid];
                    const addRow = rateMap[`${code}${modeShort}0.5A`];
                    if (baseRow && baseRow[zoneKey] != null) {
                        appliedRate = _num(baseRow[zoneKey]);
                        addRate = (addRow && addRow[zoneKey] != null) ? _num(addRow[zoneKey]) : null;
                        if (addRate !== null) {
                            const extraSteps = Math.max(0, Math.round(weightCeiling * 2) - 1);
                            buyFreight = appliedRate + extraSteps * addRate;
                        } else {
                            buyFreight = appliedRate;
                        }
                    }
                }
            } else {
                const thresholds = [1, 2, 3, 10, 25, 50, 100, 500, 1000];
                let selectedThreshold = thresholds[0];
                for (const t of thresholds) {
                    if (weightCeiling >= t && rateMap[`${code}${modeShort}${t}`]?.[zoneKey] != null) {
                        selectedThreshold = t;
                    }
                }
                rateUid = `${code}${modeShort}${selectedThreshold}`;
                let row = rateMap[rateUid];
                if (!row || row[zoneKey] == null) {
                    // Fallback to lowest available slab with a non-null rate for this zone
                    const avail = thresholds
                        .map(t => ({ t, uid: `${code}${modeShort}${t}`, r: rateMap[`${code}${modeShort}${t}`] }))
                        .filter(x => x.r && x.r[zoneKey] != null);
                    if (avail.length) {
                        rateUid = avail[0].uid;
                        row = avail[0].r;
                    }
                }
                if (row && row[zoneKey] != null) {
                    appliedRate = _num(row[zoneKey]);
                    buyFreight = weightCeiling * appliedRate;
                } else {
                    warnings.push(`No ${modeShort} rate found for ${code} in ${zoneKey}`);
                }
            }
        }

        // 3. CN Cost
        const buyCnCost = _resolveCnCost(carrierDetails, modeShort, options);

        // 4. Fuel & Development Surcharges
        let fuelPct = _num(carrierDetails.FUEL_CHARGES, 0);
        if (options.nonExclusiveCp && extraRules.non_exclusive_fuel !== undefined) {
            fuelPct = _num(extraRules.non_exclusive_fuel, fuelPct);
        }
        if (modeShort === 'P' && extraRules.pro_fuel !== undefined) {
            fuelPct = _num(extraRules.pro_fuel, fuelPct);
        }
        const fuelAmt = buyFreight * fuelPct;
        const devAmt = buyFreight * _num(carrierDetails.DEV_CHARGES, 0);
        const buyFuelDev = fuelAmt + devAmt;

        // 5. VAS (COD, To-Pay, FOV/Risk, PoD, OTP Reg)
        let codAmt = 0;
        if (options.cod) {
            const codSlabs = _parseJson(carrierDetails.COD_SLABS, null);
            const slabFee = _evalSlabList(codSlabs, _num(declaredValue, 0));
            codAmt = slabFee !== null
                ? slabFee
                : Math.max(_num(carrierDetails.COD_MIN_CHARGE, 0), _num(declaredValue, 0) * _num(carrierDetails.PCT_COD_IF, 0));
        }

        let topayAmt = 0;
        if (options.topay) {
            if (Array.isArray(extraRules.topay_slabs) && extraRules.topay_slabs.length) {
                const slabTopay = _evalSlabList(extraRules.topay_slabs, buyFreight);
                topayAmt = slabTopay !== null ? slabTopay : 0;
            } else {
                const flatTopay = _num(carrierDetails.TOPAY_CHARGES, 0);
                const pctTopay = buyFreight * _num(carrierDetails.PCT_TOPAY_IF, 0);
                topayAmt = Math.max(flatTopay, pctTopay);
            }
        }

        let fovAmt = 0;
        if (options.fov) {
            const fovType = String(options.fovType || 'OWNER').toUpperCase();
            const slabs = _parseJson(
                fovType === 'CARRIER' ? carrierDetails.FOV_CARRIER_SLABS : carrierDetails.FOV_OWNER_SLABS,
                null
            );
            const slabFee = _evalSlabList(slabs, _num(declaredValue, 0));
            fovAmt = slabFee !== null
                ? slabFee
                : Math.max(_num(carrierDetails.FOV_MIN_CHARGE, 0), _num(declaredValue, 0) * _num(carrierDetails.PCT_FOV_IF, 0));
        }

        const podAmt = options.pod ? _num(extraRules.pod_fee, 0) : 0;
        const otpRegAmt = options.otpReg ? _num(extraRules.otp_reg_fee, 0) : 0;
        const buyVas = codAmt + topayAmt + fovAmt + podAmt + otpRegAmt;

        // 6. Other Buy Cost (Heavy piece, delivery charges, packing, ODA)
        let deliveryAmt = 0;
        if (extraRules.delivery_dox && (modeShort === 'E' || modeShort === 'P') && chgWt <= 0.5) {
            deliveryAmt = _num(extraRules.delivery_dox, 0);
        } else if (extraRules.delivery_per_kg) {
            deliveryAmt = Math.ceil(chgWt) * _num(extraRules.delivery_per_kg, 0);
        }
        const packingAmt = chgWt * _num(carrierDetails.PACKING_CHARGES, 0);
        const odaAmt = _num(options.odaActual, 0);
        const otherBuyCost = heavyPieceFee + deliveryAmt + packingAmt + odaAmt;

        // 7. GST & Total
        const preTaxTotal = buyFreight + buyCnCost + buyFuelDev + buyVas + otherBuyCost;
        const gstInc = String(carrierDetails.GST_INC || 'E').trim().toUpperCase();
        let buyGst = 0;
        let totalBuyCost = preTaxTotal;
        if (gstInc === 'I' || gstInc === 'Y') {
            buyGst = (preTaxTotal / 1.18) * 0.18;
            totalBuyCost = preTaxTotal;
        } else if (gstInc === 'N') {
            buyGst = 0;
            totalBuyCost = preTaxTotal;
        } else {
            buyGst = preTaxTotal * 0.18;
            totalBuyCost = preTaxTotal + buyGst;
        }

        return {
            CARRIER: code,
            MODE: modeShort,
            ZONE: zoneKey,
            actualWeight: _round2(totalActualWt),
            volumetricWeight: _round2(totalVolWt),
            chargeableWeight: _round2(chgWt),
            appliedWeight: weightCeiling,
            volDivisor,
            rateUid,
            appliedRate,
            addRate,
            BUY_FREIGHT: _round2(buyFreight),
            BUY_CN_COST: _round2(buyCnCost),
            BUY_FUEL_DEV: _round2(buyFuelDev),
            BUY_VAS: _round2(buyVas),
            OTHER_BUY_COST: _round2(otherBuyCost),
            BUY_GST: _round2(buyGst),
            TOTAL_BUY_COST: _round2(totalBuyCost),
            warnings,
            breakdown: {
                fuel: _round2(fuelAmt),
                dev: _round2(devAmt),
                cod: _round2(codAmt),
                topay: _round2(topayAmt),
                fov: _round2(fovAmt),
                pod: _round2(podAmt),
                otpReg: _round2(otpRegAmt),
                heavyPiece: _round2(heavyPieceFee),
                delivery: _round2(deliveryAmt),
                packing: _round2(packingAmt),
                oda: _round2(odaAmt),
            },
        };
    }

export { calculateCarrierBuyCost };
export default { calculateCarrierBuyCost };

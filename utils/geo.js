// ============================================================================
// GEO.JS — Geolocation & Reverse Geocoding Helpers (React Native & Web)
// ============================================================================
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { searchPin } from './searchpin';

// Memory cache for reverse geocoded coordinates to avoid redundant network lookups
const GEO_CACHE = new Map();

/**
 * Reverse geocode latitude and longitude into an address object and human-readable string.
 * Works seamlessly on Native (via expo-location) and Web (via OpenStreetMap Nominatim fallback).
 *
 * @param {string|{latitude: number, longitude: number}} coords - "lat,lon" or object
 * @returns {Promise<{formattedAddress: string, street: string, landmark: string, city: string, state: string, pincode: string, stateCode: string, gstCode: string, country: string, latitude: number, longitude: number}|null>}
 */
export async function reverseGeocodeCoords(coords) {
  if (!coords) return null;
  let lat, lon;
  if (typeof coords === 'string') {
    const parts = coords.split(',').map(s => parseFloat(s.trim()));
    if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      lat = parts[0];
      lon = parts[1];
    }
  } else if (typeof coords === 'object' && coords.latitude != null && coords.longitude != null) {
    lat = parseFloat(coords.latitude);
    lon = parseFloat(coords.longitude);
  }

  if (lat == null || lon == null || isNaN(lat) || isNaN(lon)) return null;

  const cacheKey = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  if (GEO_CACHE.has(cacheKey)) {
    return GEO_CACHE.get(cacheKey);
  }

  try {
    if (Platform.OS !== 'web') {
      const results = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
      if (results && results.length > 0) {
        const item = results[0];
        const street = [item.streetNumber, item.street || item.name].filter(Boolean).join(' ');
        const landmark = item.district || item.subregion || '';
        const city = item.city || item.subregion || '';
        const state = item.region || '';
        const pincode = item.postalCode ? String(item.postalCode).replace(/\D/g, '').slice(0, 6) : '';

        let stateCode = '';
        let gstCode = '';
        if (pincode && /^\d{6}$/.test(pincode)) {
          const pinRes = await searchPin(pincode);
          if (pinRes?.found) {
            stateCode = pinRes.STATE_CODE || '';
            gstCode = pinRes.GST_CODE || '';
          }
        }

        const addressParts = [
          street,
          landmark,
          city,
          state,
          pincode,
          item.country
        ].filter(Boolean);

        const result = {
          formattedAddress: addressParts.join(', '),
          street: street || item.name || '',
          landmark: landmark || '',
          city: city || '',
          state: state || '',
          pincode: pincode || '',
          stateCode,
          gstCode,
          country: item.country || 'India',
          latitude: lat,
          longitude: lon,
        };

        GEO_CACHE.set(cacheKey, result);
        return result;
      }
    }

    // Web fallback using OpenStreetMap Nominatim API
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
      { headers: { 'User-Agent': 'Post4ex-App/1.0' } }
    );
    if (response.ok) {
      const data = await response.json();
      const addr = data.address || {};
      const street = [addr.house_number, addr.road || addr.pedestrian || addr.street].filter(Boolean).join(' ');
      const landmark = addr.neighbourhood || addr.suburb || addr.residential || addr.commercial || '';
      const city = addr.city || addr.town || addr.village || addr.municipality || addr.county || '';
      const state = addr.state || '';
      const pincode = addr.postcode ? String(addr.postcode).replace(/\D/g, '').slice(0, 6) : '';

      let stateCode = '';
      let gstCode = '';
      if (pincode && /^\d{6}$/.test(pincode)) {
        const pinRes = await searchPin(pincode);
        if (pinRes?.found) {
          stateCode = pinRes.STATE_CODE || '';
          gstCode = pinRes.GST_CODE || '';
        }
      }

      const addressParts = [
        street,
        landmark,
        city,
        state,
        pincode,
        addr.country
      ].filter(Boolean);

      const result = {
        formattedAddress: addressParts.length > 0 ? addressParts.join(', ') : (data.display_name || ''),
        street: street || '',
        landmark: landmark || '',
        city: city || '',
        state: state || '',
        pincode: pincode || '',
        stateCode,
        gstCode,
        country: addr.country || 'India',
        latitude: lat,
        longitude: lon,
      };

      GEO_CACHE.set(cacheKey, result);
      return result;
    }
  } catch (err) {
    console.warn('Reverse geocode error:', err);
  }
  return null;
}

/**
 * Calculate distance in km between two "lat,lon" strings using Haversine.
 * @param {string} coords1 — "lat,lon"
 * @param {string} coords2 — "lat,lon"
 * @returns {string|null}
 */
export function geoCalcDistance(coords1, coords2) {
  if (!coords1 || !coords2) return null;
  const [lat1, lon1] = coords1.split(',').map(Number);
  const [lat2, lon2] = coords2.split(',').map(Number);
  if ([lat1, lon1, lat2, lon2].some(isNaN)) return null;
  const R = 6371;
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return (R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2);
}

if (typeof window !== 'undefined') {
  window.reverseGeocodeCoords = reverseGeocodeCoords;
  window.geoCalcDistance = geoCalcDistance;
}

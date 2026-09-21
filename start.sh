#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
#  ⚡ GENIE_REACT Launcher — Smart Auto-IP Discovery & LAN Bridge
# ─────────────────────────────────────────────────────────────
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# 1. Clean port 8081/8082 of any dangling processes
if command -v fuser &>/dev/null; then
    fuser -k 8081/tcp 2>/dev/null || true
fi
if command -v lsof &>/dev/null; then
    lsof -ti:8081 2>/dev/null | xargs -r kill -9 2>/dev/null || true
fi
pkill -f "metro.*8081" 2>/dev/null || true
pkill -f "expo.*start" 2>/dev/null || true

# 2. Robust Multi-Method LAN IP Discovery (Works in PRoot, Termux, Linux, ChromeOS)
DISCOVERED_IP=""

# Method A: Check cached file
if [ -f "$HOME/.chromebook_wifi_ip" ]; then
    DISCOVERED_IP=$(cat "$HOME/.chromebook_wifi_ip" | tr -d ' \r\n')
fi

# Method B: Python socket route lookup (most reliable in PRoot)
if [ -z "$DISCOVERED_IP" ] && command -v python3 &>/dev/null; then
    DISCOVERED_IP=$(python3 -c "import socket; s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect(('8.8.8.8', 80)); print(s.getsockname()[0]); s.close()" 2>/dev/null || true)
fi

# Method C: hostname -I (first non-loopback IPv4)
if [ -z "$DISCOVERED_IP" ] && command -v hostname &>/dev/null; then
    DISCOVERED_IP=$(hostname -I 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ && $i !~ /^127\./) {print $i; exit}}' || true)
fi

# Fallback: Default to localhost if completely disconnected
if [ -z "$DISCOVERED_IP" ]; then
    DISCOVERED_IP="127.0.0.1"
fi

# 3. Auto-detect & reverse port forward connected Android / ChromeOS ADB devices
adb connect 100.115.92.2:5555 2>/dev/null || true
DEVICES=$(adb devices 2>/dev/null | awk 'NR>1 && $2=="device" {print $1}')

if [ -n "$DEVICES" ]; then
    echo "🔌 Connected Android ADB Device(s):"
    for dev in $DEVICES; do
        DEV_NAME=$(adb -s "$dev" shell getprop ro.product.model 2>/dev/null | tr -d '\r\n' || echo "$dev")
        echo "   📱 $dev ($DEV_NAME)"
        adb -s "$dev" reverse tcp:8081 tcp:8081 2>/dev/null || true
        adb -s "$dev" reverse tcp:8082 tcp:8082 2>/dev/null || true
        adb -s "$dev" reverse tcp:19000 tcp:19000 2>/dev/null || true
    done
fi

# 4. Environment flags
export REACT_NATIVE_PACKAGER_HOSTNAME="$DISCOVERED_IP"
export EXPO_NO_TELEMETRY=1
export EXPO_TOKEN="FaffilCCvzYoP4e7QvClpWpPI7HbxcWgo0PFwkmk"
export NGROK_AUTHTOKEN="5W1bR67GNbWcXqmxZzBG1_56GezNeaX6sSRvn8npeQ8"
export NODE_OPTIONS="--max-old-space-size=2048"

echo ""
echo "═══════════════════════════════════════════════════════════"
echo "   ⚡ GENIE_REACT — LAN & Multi-Device Exposed Mode"
echo "═══════════════════════════════════════════════════════════"
echo "  ✓ Exposed LAN IP       : $DISCOVERED_IP"
echo "  ✓ Port                 : 8081"
echo "  ✓ Expo Target URI      : exp://$DISCOVERED_IP:8081"
echo "  ✓ ADB Reverse Bridge   : $([ -n "$DEVICES" ] && echo 'Active' || echo 'None')"
echo "  ✓ Scan QR Code on Wi-Fi phone or open URL in Expo Go"
echo "═══════════════════════════════════════════════════════════"
echo ""

# 5. Launch Expo bound to LAN IP
exec npx expo start --host lan --clear "$@"

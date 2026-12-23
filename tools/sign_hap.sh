#!/usr/bin/env bash
# Signs an unsigned HarmonyOS HAP with AGC certificate material provided through env vars.
#
# Required env:
#   HAP_SIGN_P12_B64     base64 of the keystore (.p12)
#   HAP_SIGN_CER_B64     base64 of the app certificate (.cer)
#   HAP_SIGN_P7B_B64     base64 of the provisioning profile (.p7b)
#   HAP_SIGN_STORE_PWD   keystore password
#   HAP_SIGN_KEY_PWD     key password (defaults to HAP_SIGN_STORE_PWD)
#   HAP_SIGN_ALIAS       key alias (default: mihonsy)
# Optional:
#   HOS_SDK_HOME         HarmonyOS SDK root (exported by ErBWs/setup-ohos, or set to the CLT sdk dir)
#   HAP_SIGN_TOOL_JAR    explicit path to hap-sign-tool.jar
#
# Usage: tools/sign_hap.sh <unsigned.hap> <signed.hap>
set -euo pipefail

IN="${1:?usage: sign_hap.sh <unsigned-input.hap> <signed-output.hap>}"
OUT="${2:?usage: sign_hap.sh <unsigned-input.hap> <signed-output.hap>}"

for v in HAP_SIGN_P12_B64 HAP_SIGN_CER_B64 HAP_SIGN_P7B_B64 HAP_SIGN_STORE_PWD; do
  if [ -z "${!v:-}" ]; then
    echo "sign_hap: 缺少环境变量 $v" >&2
    exit 2
  fi
done

ALIAS="${HAP_SIGN_ALIAS:-mihonsy}"
KEY_PWD="${HAP_SIGN_KEY_PWD:-$HAP_SIGN_STORE_PWD}"

decode_b64() {
  local value="$1" dest="$2"
  if printf '%s' "$value" | base64 -d >"$dest" 2>/dev/null; then
    return 0
  fi
  # macOS uses -D instead of -d
  printf '%s' "$value" | base64 -D >"$dest"
}

JAR="${HAP_SIGN_TOOL_JAR:-}"
if [ -z "$JAR" ]; then
  for candidate in \
    "${HOS_SDK_HOME:-}/default/openharmony/toolchains/lib/hap-sign-tool.jar" \
    "${HOS_SDK_HOME:-}/openharmony/toolchains/lib/hap-sign-tool.jar" \
    "${DEVECO_SDK_HOME:-}/default/openharmony/toolchains/lib/hap-sign-tool.jar" \
    "/opt/command-line-tools/sdk/default/openharmony/toolchains/lib/hap-sign-tool.jar" \
    "$HOME/ohos-sdk/command-line-tools/sdk/default/openharmony/toolchains/lib/hap-sign-tool.jar"; do
    if [ -f "$candidate" ]; then
      JAR="$candidate"
      break
    fi
  done
fi
if [ -z "$JAR" ] || [ ! -f "$JAR" ]; then
  # Last resort: search common SDK roots (bounded depth).
  JAR="$(find "${HOS_SDK_HOME:-/nonexistent}" "${HOME}/ohos-sdk" -maxdepth 8 -name 'hap-sign-tool.jar' 2>/dev/null | head -n 1 || true)"
fi
if [ -z "$JAR" ] || [ ! -f "$JAR" ]; then
  echo "sign_hap: 找不到 hap-sign-tool.jar，请设置 HOS_SDK_HOME 或 HAP_SIGN_TOOL_JAR" >&2
  exit 3
fi
command -v java >/dev/null 2>&1 || { echo "sign_hap: 需要 java（JDK 17/21）" >&2; exit 3; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$(dirname "$OUT")"

decode_b64 "$HAP_SIGN_P12_B64" "$TMP/app.p12"
decode_b64 "$HAP_SIGN_CER_B64" "$TMP/app.cer"
decode_b64 "$HAP_SIGN_P7B_B64" "$TMP/app.p7b"

echo "sign_hap: tool = $JAR"
java -jar "$JAR" sign-app \
  -keyAlias "$ALIAS" \
  -signAlg "SHA256withECDSA" \
  -mode "localSign" \
  -appCertFile "$TMP/app.cer" \
  -profileFile "$TMP/app.p7b" \
  -inFile "$IN" \
  -outFile "$OUT" \
  -keystoreFile "$TMP/app.p12" \
  -keyPwd "$KEY_PWD" \
  -keystorePwd "$HAP_SIGN_STORE_PWD"

echo "sign_hap: signed -> $OUT"

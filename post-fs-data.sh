#!/system/bin/sh
# KernelSU post-fs-data.sh for MediatekIMS-VoLTE-GSI
# Applies IMS / VoLTE system properties and fixes overlay file permissions
# Runs after the filesystem is mounted and the module overlay is active.

MODDIR=${0%/*}

# ---------------------------------------------------------------------------
# Apply IMS / VoLTE system properties.
# resetprop works on read-only partitions (typical on GSI ROMs) and is the
# recommended tool under KernelSU. Falls back to setprop if resetprop is not
# available.
# ---------------------------------------------------------------------------
if command -v resetprop >/dev/null 2>&1; then
  resetprop persist.dbg.allow_ims_off 1
  resetprop persist.dbg.volte_avail_ovr 1
  resetprop persist.dbg.vt_avail_ovr 1
  resetprop persist.dbg.wfc_avail_ovr 1
else
  setprop persist.dbg.allow_ims_off 1
  setprop persist.dbg.volte_avail_ovr 1
  setprop persist.dbg.vt_avail_ovr 1
  setprop persist.dbg.wfc_avail_ovr 1
fi

# ---------------------------------------------------------------------------
# Fix permissions on the overlaid files so the system can read/execute them.
# The files live under $MODDIR/system/... and are overlaid onto /system/...
# by KernelSU automatically at boot.
# ---------------------------------------------------------------------------
chmod 644 "$MODDIR/system/etc/permissions/"*.xml 2>/dev/null
chmod 755 "$MODDIR/system/priv-app/ImsService" 2>/dev/null
chmod 644 "$MODDIR/system/priv-app/ImsService/ImsService.apk" 2>/dev/null
chmod 755 "$MODDIR/system/product/overlay" 2>/dev/null
chmod 644 "$MODDIR/system/product/overlay/MediatekTelephonyImsConfig.apk" 2>/dev/null

# Restore SELinux contexts if restorecon is available (helps on enforcing GSI)
if command -v restorecon >/dev/null 2>&1; then
  restorecon -R "$MODDIR/system/etc/permissions" 2>/dev/null
  restorecon -R "$MODDIR/system/priv-app/ImsService" 2>/dev/null
  restorecon -R "$MODDIR/system/product/overlay" 2>/dev/null
fi

#!/system/bin/sh
# KernelSU uninstall.sh for volte-properties-mtk-ims
# Runs when the module is removed. Cleans up the properties set by this module.

MODDIR=${0%/*}

if command -v resetprop >/dev/null 2>&1; then
  resetprop --remove persist.dbg.allow_ims_off 2>/dev/null
  resetprop --remove persist.dbg.volte_avail_ovr 2>/dev/null
  resetprop --remove persist.dbg.vt_avail_ovr 2>/dev/null
  resetprop --remove persist.dbg.wfc_avail_ovr 2>/dev/null
else
  # setprop cannot remove properties; leave them as-is on uninstall.
  :
fi

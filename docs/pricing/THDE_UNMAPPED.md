# THDE zone mapping notes

The committed `pricing/seed/shipping.json` seed provides ISO-2 codes for the THDE zone country lists. No unresolved zone country remains after these explicit aliases:

| Source label | ISO-2 used | Reason |
|---|---|---|
| Netherlands Antilles | CW | Legacy territory label; mapped to Curaçao. |
| Somaliland (Bắc Somali) | SO | No ISO-3166-1 code for Somaliland; uses Somalia's code. |
| Somaliland, Rep Of (XS) | SO | `XS` is not an ISO-3166-1 code; uses Somalia's code. |
| Cộng hòa Trung Mỹ | CF | The source label refers to Central African Republic (CF), not a Central American country. |

The service-specific exceptions follow spec v0.2: UPS zone `CNS` maps to rate column `10`; FedEx `IL` uses its `Israel` column and `MX` uses `US/CA`; DHL SIN `BN` and `PK` use their dedicated columns, while `SG` has no DHL SIN mapping. DHL fuel status remains unknown (`null`).

Shipping imports and startup normalization retain the source amount in `vnd` (and `sourceVnd` for compatibility). The “never cheaper than a lighter bracket” rule and anomaly flags are derived from those raw amounts; no source cell is rewritten to its floor value. Per-country or per-region zone changes are stored separately in `pricing_settings.shippingZoneOverrides` and survive restart without editing the source seed.

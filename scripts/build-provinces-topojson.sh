#!/usr/bin/env bash
# Rebuilds src/lib/reference/provinces.topo.json from OCHA HDX COD-AB Thailand (Royal Thai Survey
# Department, CC BY-IGO), as docs/research/thai-province-geojson.md describes. The download is
# about 370 MB; it goes to a temporary folder under the repo, not /tmp.
# Join on adm1_srcid (TH10 -> 10): adm1_pcode is a running number (THA.001), not a province code.
set -euo pipefail
cd "$(dirname "$0")/.."
url='https://data.humdata.org/dataset/d24bdc45-eb4c-4e3d-8b16-44db02667c27/resource/0f240572-8ae8-4c8c-8928-894051d26a48/download/tha_admin_boundaries.geojson.zip'
work=$(mktemp -d ./.provinces-XXXXXX)
trap 'rm -rf "$work"' EXIT
curl -fsSL -o "$work/tha.zip" "$url"
unzip -q -d "$work" "$work/tha.zip" tha_admin1.geojson
pnpm dlx mapshaper@0.6.121 -i "$work/tha_admin1.geojson" \
	-simplify 0.5% weighting=0.7 keep-shapes \
	-each "prov_code=adm1_srcid.slice(2), iso='TH-'+adm1_srcid.slice(2), name_th=adm1_name1, name_en=adm1_name" \
	-filter-fields prov_code,iso,name_th,name_en \
	-rename-layers provinces \
	-o format=topojson quantization=1e5 src/lib/reference/provinces.topo.json

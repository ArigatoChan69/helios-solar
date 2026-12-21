"""Generate the independent PV model checks used in Vitest. No network data."""
import datetime as dt
import json
from pathlib import Path

import pandas as pd
import pvlib

assert pvlib.__version__ == '0.16.2'
lat, lon = 6.1254, 102.2381
cases = []
for year, day, hour, tilt, azimuth, ghi, dni, dhi, temperature in [
    (2025, 3, 8.5, 15, 180, 220, 360, 100, 26),
    (2025, 80, 13.5, 20, 100, 860, 710, 150, 31),
    (2024, 172, 16.125, 0, 195, 660, 640, 165, 29),
    (2025, 266, 11.5, 32, 290, 610, 510, 200, 32),
    (2024, 355, 17.5, 55, 72, 340, 400, 155, 27)
]:
    t = pd.Timestamp(year, 1, 1, tz='Asia/Kuala_Lumpur') + dt.timedelta(days=day-1, hours=hour)
    sol = pvlib.solarposition.get_solarposition(pd.DatetimeIndex([t]), lat, lon, altitude=0).iloc[0]
    poa = pvlib.irradiance.get_total_irradiance(tilt,azimuth,sol.zenith,sol.azimuth,dni,ghi,dhi,albedo=.2,model='isotropic')
    g = poa['poa_global']
    p = pvlib.pvsystem.pvwatts_dc(g,temperature+25*g/800,4.96,-.0034)
    cases.append(dict(year=year,day=day,hour=hour,tilt=tilt,azimuth=azimuth,ghi=ghi,dni=dni,dhi=dhi,temp=temperature,
                      altitude=sol.elevation,solarAz=sol.azimuth,poa=g,dc=p))
Path(__file__).with_name('pvlib.json').write_text(json.dumps(cases, indent=2)+'\n')

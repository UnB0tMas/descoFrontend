import { Injectable, inject } from '@angular/core';
import { GeolocationService } from '../../core/browser/geolocation.service';

@Injectable({providedIn:'root'})
export class PredioDirectionsService {
  private readonly geo=inject(GeolocationService);
  valid(lat?:number|null,lon?:number|null):boolean {
    return lat!=null&&lon!=null&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;
  }
  async open(lat:number,lon:number):Promise<void> {
    if(!this.valid(lat,lon)||typeof window==='undefined')return;
    // Open synchronously to avoid popup blocking; coordinates are not persisted.
    const tab=window.open('about:blank','_blank');
    if(!tab)return;
    tab.opener=null;
    const url=new URL('https://www.google.com/maps/dir/');
    url.searchParams.set('api','1');url.searchParams.set('destination',`${lat},${lon}`);
    try {const p=await this.geo.current();url.searchParams.set('origin',`${p.latitude},${p.longitude}`);} catch { /* Maps can request its own location. */ }
    tab.location.replace(url.toString());
  }
}

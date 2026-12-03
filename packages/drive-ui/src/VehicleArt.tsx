'use client';
import {vehicleSprite,type VehicleAppearance} from './vehicle-photography';
import './vehicle-photography.css';
export {vehicleAppearance,vehicleMarkerSvg} from './vehicle-photography';
export type {VehicleAppearance} from './vehicle-photography';

export default function VehicleArt({vehicle,kind='GO'}:{vehicle?:VehicleAppearance|null;kind?:string}) {
 const sprite=vehicleSprite(vehicle,kind);
 return <span className="d-vehicle-art d-vehicle-photo" aria-hidden="true" data-vehicle-body={sprite.body} data-vehicle-paint={sprite.paint}><svg viewBox={sprite.viewBox} preserveAspectRatio="xMidYMid meet" overflow="hidden" focusable="false"><image href={sprite.source} x="0" y="0" width={sprite.atlasWidth} height={sprite.atlasHeight}/></svg></span>;
}

import car from './volvo-icons/car.svg?raw';
import parking from './volvo-icons/parking.svg?raw';
import phone from './volvo-icons/phone.svg?raw';
import lockOpen from './volvo-icons/lock-open.svg?raw';
import battery from './volvo-icons/battery.svg?raw';
import navigation from './volvo-icons/navigation.svg?raw';

export const volvoIcons = {
  car: { label: 'Car', svg: car },
  parking: { label: 'Parking circled', svg: parking },
  phone: { label: 'Phone', svg: phone },
  'lock-open': { label: 'Lock open', svg: lockOpen },
  battery: { label: 'Battery frame', svg: battery },
  navigation: { label: 'Navigation arrow', svg: navigation }
};

export function volvoIcon(name) {
  const icon = volvoIcons[name];
  return icon ? `<img class="story-icon" src="data:image/svg+xml,${encodeURIComponent(icon.svg)}" alt="">` : '';
}

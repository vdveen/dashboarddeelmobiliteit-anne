import moment from 'moment';
import { getProviderColor, getPrettyProviderName, getProviderWebsiteUrl } from '../../../helpers/providers';
import { getPrettyVehicleTypeName } from '../../../helpers/vehicleTypes';
import { getVehicleTypeIconSrc, getVehicleTypeIconAlt } from '../../../helpers/vehicleTypeIconCommon';
import { popupColor, popupElement, popupHttpUrl } from '../../../helpers/popupDom';
import { createProviderLabel } from '../../PrestatiesAanbieders/ProviderLabel';
import { HUB_MARGIN_M, PARKEERAFSTAND_BANDS, parkeerafstandBandFor } from '../../../helpers/parkingCompliance';

type Properties = Record<string, any>;
export interface VehiclePopupOptions {
  canSeeVehicleId: boolean;
  filterDate: string;
  hideProviderTitle?: boolean;
}

function header(properties: Properties, providers: any[], options: VehiclePopupOptions) {
  const type = getPrettyVehicleTypeName(properties.form_factor) || '';
  return createProviderLabel(`${getPrettyProviderName(properties.system_id)} ${type}`,
    getProviderColor(providers, properties.system_id), { showTitle: !options.hideProviderTitle });
}

export function createVehiclePopup(properties: Properties, providers: any[], options: VehiclePopupOptions): HTMLElement {
  const root = popupElement('div');
  root.append(header(properties, providers, options));
  const body = popupElement('div', 'Map-popup-body');
  if (properties.in_public_space_since) {
    const time = moment(properties.in_public_space_since, moment.ISO_8601, true).locale('nl');
    if (time.isValid()) {
      const parked = popupElement('div', '', `Staat hier sinds ${time.from(options.filterDate)}`);
      parked.append(popupElement('br'), document.createTextNode(`Geparkeerd sinds: ${time.format('DD-MM-YYYY HH:mm')}`));
      body.append(parked);
    }
  }
  const hubDistance = properties.hub_distance_m;
  if (hubDistance !== null && hubDistance !== undefined && hubDistance !== '' && Number.isFinite(Number(hubDistance))) {
    const meters = Number(hubDistance);
    // The band comes from the unrounded distance
    const band = PARKEERAFSTAND_BANDS[Number(properties.afstand_bin)] || PARKEERAFSTAND_BANDS[parkeerafstandBandFor(meters)];
    let text = 'Staat in een parkeerhub';
    if (meters > 0) {
      text = `${meters.toLocaleString('nl-NL')} meter van de dichtstbijzijnde parkeerhub (`
        + (band.outside ? band.name.toLowerCase() : `binnen de marge van ${HUB_MARGIN_M} m`) + ')';
    }
    body.append(popupElement('div', '', text));
  }
  const distance = properties.distance_in_meters;
  if (distance !== null && distance !== undefined && distance !== '' && Number.isFinite(Number(distance))) {
    body.append(popupElement('div', '', `Dit voertuig is ${Number(distance)} meter verplaatst`));
  }
  if (options.canSeeVehicleId && properties.vehicle_id) {
    body.append(popupElement('div', 'mt-4 mb-4 text-xs block text-gray-400', properties.vehicle_id));
  }
  const website = popupHttpUrl(getProviderWebsiteUrl(properties.system_id));
  if (website) {
    const wrapper = popupElement('div', 'mt-2');
    const link = popupElement('a', 'inline-block py-1 px-2 text-white rounded-md hover:opacity-80', 'website');
    link.href = website;
    link.rel = 'external noopener noreferrer';
    link.target = '_blank';
    link.style.backgroundColor = popupColor(getProviderColor(providers, properties.system_id));
    wrapper.append(link);
    body.append(wrapper);
  }
  root.append(body);
  return root;
}

export function createVehicleOverlapPopup(features: any[], providers: any[], options: VehiclePopupOptions, onSelect: (feature: any) => void): HTMLElement {
  const root = popupElement('div');
  root.append(header(features[0].properties || {}, providers, options));
  const body = popupElement('div', 'Map-popup-body');
  const table = popupElement('table', 'dd-vehicle-overlap-table');
  const columns = popupElement('colgroup');
  columns.append(popupElement('col'), popupElement('col', 'dd-vehicle-since-col'));
  const heading = popupElement('tr');
  for (const label of ['voertuig-id', 'sinds']) heading.append(popupElement('th', '', label));
  const thead = popupElement('thead');
  thead.append(heading);
  const tbody = popupElement('tbody');
  for (const feature of features) {
    const properties = feature.properties || {};
    const vehicleId = options.canSeeVehicleId ? properties.vehicle_id || '-' : '-';
    const row = popupElement('tr', 'dd-vehicle-overlap-row');
    row.style.cursor = 'pointer';
    // Long vehicle IDs wrap inside their column instead of pushing the table out of the popup
    const cell = popupElement('td', 'dd-vehicle-id-cell');
    const button = popupElement('button', 'dd-vehicle-id', vehicleId);
    button.type = 'button';
    button.title = vehicleId;
    button.setAttribute('aria-label', `Toon voertuig ${options.canSeeVehicleId ? properties.vehicle_id || '' : ''}`);
    cell.append(button);
    const sinceCell = popupElement('td', 'dd-vehicle-since-cell');
    const since = popupElement('div', 'dd-vehicle-since');
    const icon = popupElement('img');
    icon.src = getVehicleTypeIconSrc(properties.form_factor);
    icon.alt = getVehicleTypeIconAlt(properties.form_factor);
    Object.assign(icon.style, { height: '18px', width: 'auto' });
    const dateTime = popupElement('span', 'dd-vehicle-since-datetime');
    const time = moment(properties.in_public_space_since, moment.ISO_8601, true);
    if (properties.in_public_space_since && time.isValid()) {
      dateTime.append(popupElement('span', '', time.format('DD/MM')), popupElement('span', '', time.format('HH:mm')));
    } else {
      dateTime.append(popupElement('span', '', '-'));
    }
    since.append(icon, dateTime);
    sinceCell.append(since);
    row.append(cell, sinceCell);
    row.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); onSelect(feature); });
    tbody.append(row);
  }
  table.append(columns, thead, tbody);
  body.append(table);
  root.append(body);
  return root;
}

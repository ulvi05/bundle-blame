import moment from 'moment';

export function formatDate(value) {
  return moment(value).format('LL');
}

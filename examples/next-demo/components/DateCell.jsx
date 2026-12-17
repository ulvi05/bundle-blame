'use client';
import moment from 'moment';
export default function DateCell({ value }) { return <span>{moment(value).format('LL')}</span>; }

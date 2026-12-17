'use client';
import * as Icons from 'react-icons/fa';
import { slugify } from '../utils/helpers';
export default function Navbar() {
  const names = Object.keys(Icons).slice(0, 3);
  return <nav>{names.map((n) => { const I = Icons[n]; return <I key={n} title={slugify(n)} />; })}</nav>;
}

import type { ReactElement } from 'react';
import { LOADING_TEXT } from '@/config/ui';

export function Loading(): ReactElement {
  return <p role="status">{LOADING_TEXT}</p>;
}

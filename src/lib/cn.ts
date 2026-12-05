import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Joins class names and lets the later Tailwind class win ("px-4" then "px-2" gives "px-2"). */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

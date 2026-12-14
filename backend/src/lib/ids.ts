import { randomInt } from 'node:crypto';

const ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I ambiguity

const digits = (n: number) => Array.from({ length: n }, () => randomInt(10)).join('');
const alnum = (n: number) => Array.from({ length: n }, () => ALNUM[randomInt(ALNUM.length)]).join('');

/** Merchant ID: "NP" + 13 digits (15 chars, ISO 8583 DE 42). */
export const newMid = () => `NP${digits(13)}`;
/** Terminal ID: "NP" + 6 digits (8 chars, DE 41). */
export const newTid = () => `NP${digits(6)}`;
/** One-time terminal activation code. */
export const newActivationCode = () => alnum(8);
/** 6-digit numeric OTP. */
export const newOtp = () => digits(6);
/** Bangla QR bill/reference number (tag 62.01/62.05), 20 chars, unique. */
export const newQrReference = () => `NPQR${Date.now().toString(36).toUpperCase()}${alnum(8)}`.slice(0, 20);
export const newNonce = () => alnum(32);

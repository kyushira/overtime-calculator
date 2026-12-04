import { describe, expect, it } from 'vitest';
import { categorise } from './categorise';

describe('categorise', () => {
  it('maps a supermarket to Food', () => {
    expect(categorise('NTUC FAIRPRICE TAMPINES')).toBe('Food');
  });

  it('maps a petrol station to Transport', () => {
    expect(categorise('SHELL KALLANG')).toBe('Transport');
  });

  it('maps an online marketplace to Shopping', () => {
    expect(categorise('SHOPEE SINGAPORE')).toBe('Shopping');
  });

  it('maps a telco to Bills', () => {
    expect(categorise('SINGTEL BILL PAYMENT')).toBe('Bills');
  });

  it('maps a streaming service to Entertainment', () => {
    expect(categorise('NETFLIX.COM')).toBe('Entertainment');
  });

  it('maps a pharmacy to Health', () => {
    expect(categorise('GUARDIAN HEALTH & BEAUTY')).toBe('Health');
  });

  it('matches lowercase input', () => {
    expect(categorise('netflix.com')).toBe('Entertainment');
  });

  it('ignores extra whitespace inside the description', () => {
    expect(categorise('SHELL   KALLANG')).toBe('Transport');
  });

  it('lets GRABFOOD beat GRAB because the longer keyword wins', () => {
    expect(categorise('GRABFOOD*A1B2')).toBe('Food');
    expect(categorise('GRAB FOOD SG')).toBe('Food');
  });

  it('still maps a plain GRAB ride to Transport', () => {
    expect(categorise('GRAB*RIDE 8821')).toBe('Transport');
  });

  it('does not match M1 inside a longer alphanumeric token', () => {
    expect(categorise('AM10 CAFE')).toBe('Other');
  });

  it('matches M1 when it stands alone', () => {
    expect(categorise('M1 LIMITED')).toBe('Bills');
  });

  it('does not match SHAW inside another word', () => {
    expect(categorise('BRADSHAW TRADING')).toBe('Other');
  });

  it('does not match UNITY inside COMMUNITY', () => {
    expect(categorise('COMMUNITY CENTRE')).toBe('Other');
  });

  it('returns Other for an unknown merchant', () => {
    expect(categorise('ACME WIDGETS PTE')).toBe('Other');
  });

  it('returns Other for an empty description', () => {
    expect(categorise('')).toBe('Other');
  });
});

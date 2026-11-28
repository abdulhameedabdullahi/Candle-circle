// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('says it does not hold or move money', () => {
    render(<App />);
    expect(
      screen.getByText('Candle Circle keeps the record. It does not hold or move money.'),
    ).toBeInTheDocument();
  });
});
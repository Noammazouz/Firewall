/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server.node';
import RootLayout, { metadata } from '@/app/layout';
import Home from '@/app/page';
import { PRODUCT_DESCRIPTION, PRODUCT_NAME } from '@/config/ui';

describe('home page', () => {
  it('shows the product name as the main heading', () => {
    render(<Home />);
    expect(screen.getByRole('heading', { level: 1, name: PRODUCT_NAME })).toBeInTheDocument();
  });
});

describe('root layout', () => {
  it('sets the language and shows the page inside the body', () => {
    const html = renderToStaticMarkup(
      <RootLayout>
        <p>content</p>
      </RootLayout>
    );
    expect(html).toMatch(
      /^<html lang="en"[^>]*>(<head><\/head>)?<body[^>]*><p>content<\/p><\/body><\/html>$/
    );
  });

  it('names the product in the browser tab', () => {
    expect(metadata).toMatchObject({ title: PRODUCT_NAME, description: PRODUCT_DESCRIPTION });
  });
});

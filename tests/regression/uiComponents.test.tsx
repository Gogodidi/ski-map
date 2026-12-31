import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import catalogRaw from '../../src/data/resortsCatalog.json';
import { I18nProvider } from '../../src/ui/i18n.tsx';
import { MESSAGES } from '../../src/ui/locales.ts';
import { PortalPage, type ResortCatalogItem } from '../../src/ui/PortalPage.tsx';
import { DownloadAppPage } from '../../src/ui/DownloadAppPage.tsx';
import { WeatherForecastBar } from '../../src/ui/WeatherForecastBar.tsx';

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn(async () => 'data:image/png;base64,MOCKQR'),
  },
}));

const catalogResorts = (catalogRaw as unknown as { resorts: ResortCatalogItem[] }).resorts;

function renderPortal(onSelectResort = vi.fn()) {
  return {
    onSelectResort,
    ...render(
      <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
        <PortalPage resorts={catalogResorts} onSelectResort={onSelectResort} />
      </I18nProvider>,
    ),
  };
}

describe('PortalPage', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'isSecureContext', {
      value: true,
      configurable: true,
    });
  });

  it('renders all 81 resorts expanded by default and invokes onSelectResort on card click', () => {
    const { onSelectResort, container } = renderPortal();
    const cards = container.querySelectorAll('.portal-card');
    expect(cards.length).toBe(81);

    fireEvent.click(cards[0]);
    expect(onSelectResort).toHaveBeenCalledTimes(1);
  });

  it('filters by zh-TW, ja, en, BC (22 areas), shows empty state, and restores on clear', () => {
    const { container } = renderPortal();
    const search = screen.getByRole('searchbox');

    fireEvent.change(search, { target: { value: '二世谷' } });
    expect(container.querySelectorAll('.portal-card').length).toBeGreaterThanOrEqual(1);

    fireEvent.change(search, { target: { value: 'ニセコ' } });
    expect(container.querySelectorAll('.portal-card').length).toBeGreaterThanOrEqual(1);

    fireEvent.change(search, { target: { value: 'Hakuba' } });
    expect(container.querySelectorAll('.portal-card').length).toBeGreaterThanOrEqual(4);

    fireEvent.change(search, { target: { value: 'BC' } });
    expect(container.querySelectorAll('.portal-card').length).toBe(22);

    fireEvent.change(search, { target: { value: 'ZZZZ_NO_SUCH_RESORT' } });
    expect(container.querySelectorAll('.portal-card').length).toBe(0);
    expect(container.querySelector('.portal-empty')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: '' } });
    expect(container.querySelectorAll('.portal-card').length).toBe(81);
  });

  it('toggles single prefecture collapse/expand and global collapse/expand all', () => {
    const { container } = renderPortal();
    const headers = container.querySelectorAll('.prefecture-header');
    expect(headers.length).toBe(16);

    // Toggle first prefecture closed
    fireEvent.click(headers[0]);
    expect(headers[0]).toHaveAttribute('aria-expanded', 'false');

    // Toggle it back open
    fireEvent.click(headers[0]);
    expect(headers[0]).toHaveAttribute('aria-expanded', 'true');

    // Global collapse all then expand all
    const toggleAllBtn = container.querySelector('.portal-expand-btn')!;
    fireEvent.click(toggleAllBtn);
    expect(container.querySelectorAll('.portal-card').length).toBe(0);
    fireEvent.click(toggleAllBtn);
    expect(container.querySelectorAll('.portal-card').length).toBe(81);
  });

  it('handles GPS nearest resort: auto-open, too-far toast, permission denied, and insecure context', () => {
    const { onSelectResort } = renderPortal();
    const locateBtn = screen.getByRole('button', { name: MESSAGES['zh-TW'].portal.locateNearest });

    // 1. Auto-open Niseko
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((ok: PositionCallback) =>
          ok({ coords: { latitude: 42.867, longitude: 140.67 } } as GeolocationPosition),
        ),
      },
    });
    fireEvent.click(locateBtn);
    expect(onSelectResort).toHaveBeenCalledWith('niseko-united');

    // 2. Too far (Tokyo)
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((ok: PositionCallback) =>
          ok({ coords: { latitude: 35.68, longitude: 139.77 } } as GeolocationPosition),
        ),
      },
    });
    fireEvent.click(locateBtn);
    expect(screen.getByRole('status')).toHaveTextContent(MESSAGES['zh-TW'].portal.locateTooFar);

    // 3. Permission denied (code 1)
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((_ok: PositionCallback, err?: PositionErrorCallback) =>
          err?.({ code: 1, message: 'denied' } as GeolocationPositionError),
        ),
      },
    });
    fireEvent.click(locateBtn);
    expect(screen.getByRole('status')).toHaveTextContent(
      MESSAGES['zh-TW'].portal.locatePermissionDenied,
    );

    // 4. Insecure context
    Object.defineProperty(window, 'isSecureContext', {
      value: false,
      configurable: true,
    });
    fireEvent.click(locateBtn);
    expect(screen.getByRole('status')).toHaveTextContent(
      MESSAGES['zh-TW'].portal.locateHttpsRequired,
    );
  });
});

describe('DownloadAppPage', () => {
  it('renders Android and iOS sections with QR codes, install steps, and latest release tags', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const tag = url.includes('ios-releases') ? 'v1.0.0' : 'v1.0.3';
        return new Response(JSON.stringify({ tag_name: tag }), { status: 200 });
      }),
    );

    const { rerender } = render(<DownloadAppPage locale="zh-TW" />);
    expect(screen.getByRole('heading', { name: '下載手機 App' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Android' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'iOS (iPhone / iPad)' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /\(v1\.0\.3\)/ })).toHaveAttribute(
        'href',
        expect.stringContaining('releases/latest/download/app-release.apk'),
      );
      expect(screen.getByRole('link', { name: /\(v1\.0\.0\)/ })).toHaveAttribute(
        'href',
        expect.stringContaining('releases/latest/download/SkiResort3D-unsigned.ipa'),
      );
    });
    expect(screen.getByAltText('Download Android App QR Code')).toHaveAttribute(
      'src',
      'data:image/png;base64,MOCKQR',
    );
    expect(screen.getByAltText('Download iOS App QR Code')).toHaveAttribute(
      'src',
      'data:image/png;base64,MOCKQR',
    );
    expect(screen.getByText(/Sideloadly/)).toBeInTheDocument();
    expect(screen.getByText(/SideStore/)).toBeInTheDocument();

    rerender(<DownloadAppPage locale="ja" />);
    expect(screen.getByRole('heading', { name: 'モバイルアプリをダウンロード' })).toBeInTheDocument();

    rerender(<DownloadAppPage locale="en" />);
    expect(screen.getByRole('heading', { name: 'Download Mobile App' })).toBeInTheDocument();
  });
});

describe('WeatherForecastBar', () => {
  it('loads elevation-specific forecast, switches elevations, expands 14-day drawer, and renders external links', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    const times = Array.from({ length: 24 }, (_, i) => `2026-12-27T${String(i).padStart(2, '0')}:00`);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('manifest.json')) {
        return new Response(
          JSON.stringify({
            origin: { lat: 42.867, lon: 140.67 },
            home: { y: 800 },
            terrain: { heightmap: { min: 300, max: 1200 } },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          elevation: 800,
          hourly: {
            time: times,
            temperature_2m: times.map(() => -4),
            wind_speed_10m: times.map(() => 6),
            wind_gusts_10m: times.map(() => 12),
            wind_direction_10m: times.map(() => 315),
            snowfall: times.map(() => 0.5),
          },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(
      <I18nProvider locale="en" messages={MESSAGES.en}>
        <WeatherForecastBar
          resortId="niseko-united"
          resortName="Niseko United"
          packUrl="/packs/niseko-test/"
        />
      </I18nProvider>,
    );

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes('open-meteo.com'))).toBe(true);
    });

    // Switch elevation to top -> triggers new Open-Meteo fetch for 1200m
    const elevBtns = container.querySelectorAll('.weather-elev-btn');
    expect(elevBtns.length).toBe(3);
    fireEvent.click(elevBtns[0]);
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([u]) => String(u).includes('elevation=1200')),
      ).toBe(true);
    });

    // Expand 14-day drawer
    const drawerToggle = container.querySelector('.ecmwf-toggle-btn');
    if (drawerToggle) {
      fireEvent.click(drawerToggle);
      await waitFor(() => {
        expect(container.querySelector('.ecmwf-drawer')).toBeInTheDocument();
      });
    }

    // External forecast links
    const links = container.querySelectorAll('a[href]');
    const hrefs = Array.from(links).map((a) => a.getAttribute('href') || '');
    expect(hrefs.some((h) => h.includes('snow-forecast.com/resorts/Niseko'))).toBe(true);
    expect(hrefs.some((h) => h.includes('windy.com'))).toBe(true);
  });
});

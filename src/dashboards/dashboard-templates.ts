// Ready-made boards. Starting from one copies its charts onto a new board,
// which is then the owner's to change; the template itself never changes.

type W = Record<string, unknown> & { id: string; title: string; type: string; source: string; measure: string };
type L = { i: string; x: number; y: number; w: number; h: number };

export type Template = { key: string; name: string; description: string; widgets: W[]; layout: L[] };

// Four numbers across the top, then charts two to a row.
function board(numbers: W[], charts: W[]): { widgets: W[]; layout: L[] } {
  const layout: L[] = numbers.map((w, i) => ({ i: w.id, x: i * 3, y: 0, w: 3, h: 2 }));
  const top = numbers.length ? 2 : 0;
  charts.forEach((w, i) => layout.push({ i: w.id, x: (i % 2) * 6, y: top + Math.floor(i / 2) * 4, w: 6, h: 4 }));
  return { widgets: [...numbers, ...charts], layout };
}

export const TEMPLATES: Template[] = [
  {
    key: 'plant-overview',
    name: 'Plant overview',
    description: 'Output, work orders, downtime and rejects on one board',
    ...board(
      [
        { id: 'w1', title: 'Good output', type: 'number', source: 'production-output', measure: 'good', range: 'd30' },
        { id: 'w2', title: 'Work orders planned', type: 'number', source: 'work-orders', measure: 'count', range: 'd30' },
        { id: 'w3', title: 'Minutes of downtime', type: 'number', source: 'downtime', measure: 'minutes', range: 'd30' },
        { id: 'w4', title: 'Rejected units', type: 'number', source: 'rejects', measure: 'qty', range: 'd30' },
      ],
      [
        { id: 'w5', title: 'Output by day', type: 'area', source: 'production-output', measure: 'total', groupBy: 'date', range: 'd30', color: 'ocean' },
        { id: 'w6', title: 'Work orders by status', type: 'donut', source: 'work-orders', measure: 'count', groupBy: 'status', range: 'all' },
        { id: 'w7', title: 'Downtime by machine', type: 'hbar', source: 'downtime', measure: 'minutes', groupBy: 'machine', range: 'd30', color: 'ember' },
        { id: 'w8', title: 'Rejects by reason', type: 'bar', source: 'rejects', measure: 'qty', groupBy: 'reason', range: 'd30', color: 'graphite' },
      ],
    ),
  },
  {
    key: 'maintenance',
    name: 'Maintenance',
    description: 'Requests, work orders, downtime and calibration',
    ...board(
      [
        { id: 'w1', title: 'Open requests', type: 'number', source: 'maintenance-requests', measure: 'count', range: 'all', filters: [{ dim: 'status', values: ['Open', 'Triaged', 'WO Created', 'In Progress', 'Monitoring', 'Inspection Required', 'Vendor Required', 'Deferred'] }] },
        { id: 'w2', title: 'Work orders planned', type: 'number', source: 'maintenance-work-orders', measure: 'count', range: 'd30' },
        { id: 'w3', title: 'Minutes of downtime', type: 'number', source: 'downtime', measure: 'minutes', range: 'd30' },
        { id: 'w4', title: 'Calibrations done', type: 'number', source: 'calibration', measure: 'count', range: 'd90' },
      ],
      [
        { id: 'w5', title: 'Requests by status', type: 'donut', source: 'maintenance-requests', measure: 'count', groupBy: 'status', range: 'all' },
        { id: 'w6', title: 'Work orders by type', type: 'bar', source: 'maintenance-work-orders', measure: 'count', groupBy: 'type', splitBy: 'status', range: 'all', stacked: true },
        { id: 'w7', title: 'Downtime by week', type: 'line', source: 'downtime', measure: 'minutes', groupBy: 'date', interval: 'week', range: 'd90', color: 'berry' },
        { id: 'w8', title: 'Calibration results', type: 'donut', source: 'calibration', measure: 'count', groupBy: 'result', range: 'y1' },
      ],
    ),
  },
  {
    key: 'quality',
    name: 'Quality',
    description: 'Rejects, scrap and production exceptions',
    ...board(
      [
        { id: 'w1', title: 'Rejected units', type: 'number', source: 'rejects', measure: 'qty', range: 'd30' },
        { id: 'w2', title: 'Scrapped units', type: 'number', source: 'scraps', measure: 'qty', range: 'd30' },
        { id: 'w3', title: 'Open exceptions', type: 'number', source: 'production-exceptions', measure: 'count', range: 'all', filters: [{ dim: 'status', values: ['Open', 'In Progress'] }] },
        { id: 'w4', title: 'Average time to resolve', type: 'number', source: 'production-exceptions', measure: 'resolution', range: 'd90' },
      ],
      [
        { id: 'w5', title: 'Rejected units by day', type: 'area', source: 'rejects', measure: 'qty', groupBy: 'date', range: 'd30', color: 'sunset' },
        { id: 'w6', title: 'Scrap by reason', type: 'hbar', source: 'scraps', measure: 'qty', groupBy: 'reason', range: 'd90', color: 'dusk' },
        { id: 'w7', title: 'Exceptions by type', type: 'bar', source: 'production-exceptions', measure: 'count', groupBy: 'exceptionType', splitBy: 'severity', range: 'd90', stacked: true },
        { id: 'w8', title: 'Exceptions by root cause', type: 'donut', source: 'production-exceptions', measure: 'count', groupBy: 'rootCause', range: 'd90' },
      ],
    ),
  },
];

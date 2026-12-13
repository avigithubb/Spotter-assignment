import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useMap } from 'react-leaflet';
import type { CorridorForecastTimeline, HeatmapMetric } from '../../types/routing';
import {
  extractRawMetricValue,
  getLayerCanvasRgba,
  normalizeLayerValue,
} from '../../utils/weatherLayers';

interface CorridorHeatmapLayerProps {
  timeline: CorridorForecastTimeline | null;
  offsetHours: number;
  metric: HeatmapMetric;
  visible: boolean;
}

export function CorridorHeatmapLayer({
  timeline,
  offsetHours,
  metric,
  visible,
}: CorridorHeatmapLayerProps) {
  const map = useMap();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ timeline, offsetHours, metric, visible });
  stateRef.current = { timeline, offsetHours, metric, visible };

  useEffect(() => {
    const CustomCanvasLayer = L.Layer.extend({
      onAdd(leafletMap: L.Map) {
        const canvas = L.DomUtil.create('canvas', 'leaflet-zoom-animated pointer-events-none');
        canvas.style.position = 'absolute';
        canvas.style.top = '0';
        canvas.style.left = '0';
        canvas.style.zIndex = '250';
        canvasRef.current = canvas;
        leafletMap.getPanes().overlayPane.appendChild(canvas);
        leafletMap.on('moveend zoomend resize', this._draw, this);
        this._draw();
        return this;
      },
      onRemove(leafletMap: L.Map) {
        leafletMap.off('moveend zoomend resize', this._draw, this);
        if (canvasRef.current && canvasRef.current.parentNode) {
          canvasRef.current.parentNode.removeChild(canvasRef.current);
        }
        canvasRef.current = null;
        return this;
      },
      _draw() {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const size = map.getSize();
        const topLeft = map.containerPointToLayerPoint([0, 0]);
        L.DomUtil.setPosition(canvas, topLeft);
        canvas.width = size.x;
        canvas.height = size.y;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, size.x, size.y);

        const { timeline: tl, offsetHours: hrs, metric: activeMetric, visible: isVisible } =
          stateRef.current;
        if (!isVisible || !tl || tl.points.length === 0) return;

        const hourSlice = tl.hours.find((h) => h.offset_hours === hrs) || tl.hours[0];
        if (!hourSlice) return;

        const samples: { x: number; y: number; val: number }[] = [];
        for (let i = 0; i < tl.points.length; i += 1) {
          const raw = extractRawMetricValue(activeMetric, hourSlice, i);
          const norm = normalizeLayerValue(activeMetric, raw);
          if (norm === null) continue;
          const [lat, lon] = tl.points[i];
          const pt = map.latLngToContainerPoint([lat, lon]);
          samples.push({ x: pt.x, y: pt.y, val: norm });
        }

        if (samples.length === 0) return;

        const step = 6;
        const zoom = map.getZoom();
        const corridorRadiusPx = Math.max(24, Math.min(90, 14 * Math.pow(1.32, zoom - 4)));
        const radiusSq = corridorRadiusPx * corridorRadiusPx;

        const offscreen = document.createElement('canvas');
        offscreen.width = Math.ceil(size.x / step);
        offscreen.height = Math.ceil(size.y / step);
        const octx = offscreen.getContext('2d');
        if (!octx) return;
        const img = octx.createImageData(offscreen.width, offscreen.height);

        for (let gy = 0; gy < offscreen.height; gy += 1) {
          const py = gy * step + step * 0.5;
          for (let gx = 0; gx < offscreen.width; gx += 1) {
            const px = gx * step + step * 0.5;
            let weightSum = 0;
            let valueSum = 0;
            let minDistSq = Infinity;

            for (let s = 0; s < samples.length; s += 1) {
              const dx = px - samples[s].x;
              const dy = py - samples[s].y;
              const dSq = dx * dx + dy * dy;
              if (dSq < minDistSq) minDistSq = dSq;
              if (dSq > radiusSq * 3.5) continue;
              const w = 1 / (dSq + 36);
              weightSum += w;
              valueSum += w * samples[s].val;
            }

            if (weightSum === 0 || minDistSq > radiusSq) continue;

            const falloff = 1 - Math.sqrt(minDistSq) / corridorRadiusPx;
            if (falloff <= 0) continue;

            const interp = valueSum / weightSum;
            const [r, g, b, baseAlpha] = getLayerCanvasRgba(activeMetric, interp);
            const idx = (gy * offscreen.width + gx) * 4;
            img.data[idx] = r;
            img.data[idx + 1] = g;
            img.data[idx + 2] = b;
            img.data[idx + 3] = Math.round(baseAlpha * Math.pow(falloff, 0.65));
          }
        }

        octx.putImageData(img, 0, 0);
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.filter = 'blur(6px)';
        ctx.drawImage(offscreen, 0, 0, size.x, size.y);
        ctx.restore();
      },
    });

    const layer = new (CustomCanvasLayer as unknown as {
      new (): L.Layer & { _draw: () => void };
    })();
    layer.addTo(map);
    (map as unknown as { _corridorHeatLayer?: { _draw: () => void } })._corridorHeatLayer = layer;

    return () => {
      map.removeLayer(layer);
    };
  }, [map]);

  useEffect(() => {
    const layer = (map as unknown as { _corridorHeatLayer?: { _draw: () => void } })
      ._corridorHeatLayer;
    if (layer) {
      layer._draw();
    }
  }, [map, timeline, offsetHours, metric, visible]);

  return null;
}

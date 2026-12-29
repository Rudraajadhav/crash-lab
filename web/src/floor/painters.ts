// Two ways to draw the same crowd: WebGL for thousands of figures, and a plain
// canvas if WebGL is missing.

import { Crowd, HIDDEN, SELLER, type Stage } from './crowd';
import { drawFigures, FIGURE } from './figures';

export interface CrowdPainter {
  readonly canvas: HTMLCanvasElement;
  resize(stage: Stage, pixelRatio: number): void;
  paint(crowd: Crowd): void;
  destroy(): void;
}

const BUYERS = '#1746d1';
const SELLERS = '#e5402a';

export async function createPainter(plainCanvas = false): Promise<CrowdPainter> {
  if (!plainCanvas) {
    try {
      return await webglPainter();
    } catch (error) {
      console.warn('WebGL is not available, using a plain canvas.', error);
    }
  }
  return canvasPainter();
}

async function webglPainter(): Promise<CrowdPainter> {
  // Loaded separately so the page itself appears sooner. The first part lets
  // PixiJS work without turning text into code, which our security header forbids.
  // Naming what we need from the second lets the build drop the rest of PixiJS.
  const noEval = import('pixi.js/unsafe-eval');
  const { Container, Particle, ParticleContainer, Rectangle, Texture, WebGLRenderer } = await import('pixi.js');
  await noEval;
  const renderer = new WebGLRenderer();
  await renderer.init({ width: 1, height: 1, backgroundAlpha: 0, antialias: false, autoDensity: true });

  const sheet = Texture.from(drawFigures(BUYERS, SELLERS));
  const cell = sheet.width / 2;
  const buyer = new Texture({ source: sheet.source, frame: new Rectangle(0, 0, cell, cell) });
  const seller = new Texture({ source: sheet.source, frame: new Rectangle(cell, 0, cell, cell) });
  const natural = FIGURE / cell;

  const stage = new Container();
  const particles = new ParticleContainer({
    texture: buyer,
    dynamicProperties: { position: true, vertex: true, uvs: true, color: true, rotation: false },
  });
  stage.addChild(particles);
  let pool: InstanceType<typeof Particle>[] = [];

  return {
    canvas: renderer.canvas,
    resize({ width, height }, pixelRatio) {
      renderer.resize(width, height, pixelRatio);
    },
    paint(crowd) {
      if (pool.length !== crowd.size) {
        particles.removeParticles();
        pool = Array.from({ length: crowd.size }, () => new Particle({ texture: buyer, anchorX: 0.5, anchorY: 0.5 }));
        particles.addParticle(...pool);
      }
      const scale = natural * crowd.scale;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        const alpha = crowd.alpha[i];
        p.alpha = alpha;
        if (alpha === 0) {
          p.scaleX = p.scaleY = 0;
          continue;
        }
        p.x = crowd.x[i];
        p.y = crowd.y[i];
        p.scaleX = p.scaleY = scale * crowd.grow[i];
        if (crowd.kind[i] !== HIDDEN) p.texture = crowd.kind[i] === SELLER ? seller : buyer;
      }
      renderer.render(stage);
    },
    destroy() {
      renderer.destroy();
    },
  };
}

function canvasPainter(): CrowdPainter {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const sheet = drawFigures(BUYERS, SELLERS);
  const cell = sheet.width / 2;
  let size = { width: 0, height: 0 };

  return {
    canvas,
    resize({ width, height }, pixelRatio) {
      size = { width, height };
      canvas.width = width * pixelRatio;
      canvas.height = height * pixelRatio;
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    },
    paint(crowd) {
      ctx.clearRect(0, 0, size.width, size.height);
      for (let i = 0; i < crowd.size; i++) {
        if (crowd.alpha[i] === 0 || crowd.x[i] > size.width) continue;
        const side = FIGURE * crowd.scale * crowd.grow[i];
        ctx.globalAlpha = crowd.alpha[i];
        const from = crowd.kind[i] === SELLER ? cell : 0;
        ctx.drawImage(sheet, from, 0, cell, cell, crowd.x[i] - side / 2, crowd.y[i] - side / 2, side, side);
      }
    },
    destroy() {},
  };
}

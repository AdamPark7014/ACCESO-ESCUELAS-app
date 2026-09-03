/**
 * Cubeta de tokens para respetar el límite oficial de la OpenAPI HCT: 5 req/s.
 *
 * El límite es de la cuenta, no del proceso: si corres varias instancias contra
 * el mismo appKey tienes que bajar `porSegundo` proporcionalmente o mover esto
 * a Redis. Aquí es en memoria a propósito — un proceso, un límite.
 */
export class RateLimiter {
  private disponibles: number;
  private ultimoRelleno = Date.now();
  private cola: Array<() => void> = [];

  constructor(private readonly porSegundo = 5) {
    this.disponibles = porSegundo;
  }

  private rellenar(): void {
    const ahora = Date.now();
    const generados = ((ahora - this.ultimoRelleno) / 1000) * this.porSegundo;
    if (generados >= 1) {
      this.disponibles = Math.min(this.porSegundo, this.disponibles + Math.floor(generados));
      this.ultimoRelleno = ahora;
    }
  }

  /** Espera hasta que haya cupo. Preserva el orden de llegada (FIFO). */
  async esperarTurno(): Promise<void> {
    this.rellenar();
    if (this.disponibles > 0 && this.cola.length === 0) {
      this.disponibles--;
      return;
    }
    await new Promise<void>((resolve) => {
      this.cola.push(resolve);
      this.programarDrenado();
    });
  }

  private drenando = false;
  private programarDrenado(): void {
    if (this.drenando) return;
    this.drenando = true;
    const tick = () => {
      this.rellenar();
      while (this.disponibles > 0 && this.cola.length > 0) {
        this.disponibles--;
        this.cola.shift()!();
      }
      if (this.cola.length > 0) {
        setTimeout(tick, Math.ceil(1000 / this.porSegundo));
      } else {
        this.drenando = false;
      }
    };
    setTimeout(tick, Math.ceil(1000 / this.porSegundo));
  }
}

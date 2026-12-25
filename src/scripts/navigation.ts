/** Scene order and pending navigation. The visible scene changes halfway through a transition. */
export class Navigation {
  readonly #positions: Map<string, number>;
  readonly last: number;
  #active: number;
  #destination: number | undefined;
  #pending: number | undefined;

  constructor(ids: string[], hash: string) {
    this.#positions = new Map(ids.map((id, index) => [id, index]));
    this.last = ids.length - 1;
    this.#active = this.resolve(hash);
  }

  resolve(hash: string): number { return this.#positions.get(hash.slice(1)) ?? 0; }
  get active(): number { return this.#active; }
  get busy(): boolean { return this.#destination !== undefined; }
  get destination(): number { return this.#destination ?? this.active; }
  get current(): number { return this.#pending ?? this.destination; }

  begin(target: number): void { this.#destination = target; }

  reveal(): number {
    this.#active = this.destination;
    return this.#active;
  }

  queue(target: number): boolean {
    this.#pending = target === this.destination ? undefined : target;
    return this.#pending !== undefined;
  }

  finish(): number | undefined {
    const next = this.#pending;
    this.#pending = undefined;
    this.#destination = undefined;
    return next;
  }
}

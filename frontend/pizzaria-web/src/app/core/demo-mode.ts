import { HttpInterceptorFn } from '@angular/common/http';
import { Observable } from 'rxjs';
import type { OrderEvent } from './realtime.service';

/**
 * Modo demonstração desligado (build normal, com a API .NET). O build "demo" (GitHub Pages) troca este
 * arquivo por demo-mode.pages.ts, que liga o backend simulado no navegador.
 */
export const DEMO_MODE = false;
export const demoInterceptors: HttpInterceptorFn[] = [];
export const demoEvents: Observable<OrderEvent> | null = null;
export function resetDemo(): void { /* sem efeito fora da demonstração */ }

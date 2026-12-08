import { HttpInterceptorFn } from '@angular/common/http';
import { Observable } from 'rxjs';
import { demoBackendInterceptor, demoEvents as events, resetDemo as reset } from '../demo/demo-backend';
import type { OrderEvent } from './realtime.service';

/** Build "demo" (GitHub Pages): a API é simulada no navegador e os dados ficam no localStorage. */
export const DEMO_MODE = true;
export const demoInterceptors: HttpInterceptorFn[] = [demoBackendInterceptor];
export const demoEvents: Observable<OrderEvent> | null = events;
export function resetDemo(): void { reset(); }

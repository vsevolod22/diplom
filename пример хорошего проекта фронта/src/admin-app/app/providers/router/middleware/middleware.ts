import type { RouteObject } from 'react-router-dom';

export type AppMiddleware = NonNullable<RouteObject['middleware']>[number];

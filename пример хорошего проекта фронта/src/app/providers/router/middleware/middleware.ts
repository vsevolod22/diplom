import { RouteObject } from "react-router-dom";

/**
 * Тип функции промежуточного обработчика маршрута.
 */
export type AppMiddleware = NonNullable<RouteObject['middleware']>[number];

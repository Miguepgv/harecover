# MesaLista

Aplicación para gestionar las reservas de un restaurante: plano editable del salón, combinaciones de mesas por número de comensales y listado del día filtrable.

## Qué incluye

- **Reservas** con nombre, hora, teléfono, pax, preferencia de mesa opcional y anotaciones
- **Plano del salón** (varios salones): crear mesas, moverlas arrastrando, juntar/separar combinaciones
- **Combinaciones de mesas** con rangos de comensales (ej. mesa 1 = 1–4, 1+2 = 5–8) para sugerir o asignar automáticamente
- **Pestañas Plano / Listado**, con filtros y orden por hora, nombre, pax o mesa
- Estado **Ha llegado**: cambia de color en el plano y en el listado

## Cómo arrancar

```bash
npm install
npm run dev
```

Abre [http://127.0.0.1:3847](http://127.0.0.1:3847).

En local usa una base en memoria (PGlite) con datos de ejemplo. Al publicar en Cursor Apps con Postgres, los datos persisten entre dispositivos.

## Uso rápido

1. Elige el día arriba a la derecha.
2. En **Plano**, pulsa **Editar plano** para crear salones/mesas o juntar mesas.
3. En **Combinaciones** define los rangos de pax (o usa “Juntar mesas” en el plano).
4. Crea una reserva: al indicar los comensales, verás sugerencias de mesa.
5. Cuando llegue el cliente, marca **Ha llegado** en el listado.

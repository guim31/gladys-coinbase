# Coinbase

Siga su cuenta de [Coinbase](https://www.coinbase.com) en Gladys: el saldo de cada cartera, su valor en su
divisa, el total de la cuenta y las cotizaciones que elija (BTC, ETH, SOL…).

La cuenta se lee con una **clave de API de solo lectura**: la integración ve los saldos, nunca puede comprar,
vender, enviar ni retirar nada. Sin clave, solo se leen las cotizaciones públicas. Sin afiliación con Coinbase.

> Desarrollada sin cuenta de Coinbase: la integración se probó con las cotizaciones públicas de Coinbase y una
> simulación de su API de cuenta fiel a la documentación (solicitudes firmadas comprobadas). Sus comentarios
> son bienvenidos.

## Lo que obtiene

- Un **dispositivo por cartera no vacía** (`Coinbase BTC Wallet`): saldo (disponible más retenido) y valor en la
  divisa de valoración, con su historial.
- Un dispositivo **total**: el valor de toda la cuenta.
- Un **dispositivo por cotización seguida** (`BTC/EUR (Coinbase)`): una unidad de la divisa en la otra.
- Un **widget de panel**: el total, las carteras con su valor, las cotizaciones seguidas. Cada bloque se puede
  ocultar.
- Un **desencadenante de escena**: el saldo de una cartera ha cambiado (depósito, compra, venta, recompensa,
  retiro).
- Dos **acciones de escena**: leer la cuenta en una frase, leer cualquier cotización.

## Requisitos

- Gladys Assistant 5.1 o posterior.
- Acceso a Internet desde el equipo de Gladys (la integración lee `api.coinbase.com`).
- Para la cuenta: una cuenta de Coinbase y una clave de API de solo lectura (abajo). Las cotizaciones no
  necesitan nada.

## Configuración

### Crear una clave de API de solo lectura

1. Abra la [Coinbase Developer Platform](https://portal.cdp.coinbase.com/projects/api-keys), con su cuenta de
   Coinbase, y luego **API keys** → **Secret API keys** → **Create API key**.
2. Dele un nombre (`Gladys`), elija el portfolio que se leerá y marque solo **View**. **Nunca Trade, nunca
   Transfer**: Gladys no los necesita, y la integración rechaza una clave que los tenga.
3. Elija el algoritmo de firma **ECDSA**: la documentación de la aplicación Coinbase lo pide. También se acepta
   una clave Ed25519 (el SDK oficial de Coinbase firma con ella), sin garantía.
4. Copie el **ID de la clave** (o el nombre `organizations/…/apiKeys/…` de una clave ECDSA) y la **clave
   privada**, mostrada una sola vez. También puede descargar el archivo JSON y pegar todo su contenido como
   clave privada.

La integración nunca necesitará más que View: una clave capaz de mover fondos sería un riesgo si su Gladys se
viera comprometido algún día.

### Ajustes

| Ajuste                     | Efecto                                                                                                     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Nombre de la clave de API  | El ID de la clave (un UUID), u `organizations/…/apiKeys/…` para una clave ECDSA. Vacío: solo cotizaciones. |
| Clave privada de la API    | El secreto de la clave (todo el bloque PEM, o Ed25519 en base64), o el archivo JSON descargado.            |
| Divisa de valoración       | EUR, USD, GBP, CHF, CAD, AUD o JPY: las carteras y el total se valoran en ella. EUR por defecto.           |
| Cotizaciones seguidas      | Separadas por comas, 20 como máximo: `BTC` (en la divisa de valoración), `ETH-USD`, `BTC-ETH`.             |
| Intervalo de actualización | De 1 a 60 minutos (5 por defecto).                                                                         |
| Idioma de los textos       | Nombres de las funciones (al crearlas) y textos enviados a las escenas. Francés por defecto.               |

Guarde, abra la pestaña **Descubrir** de la integración y cree los dispositivos que desee. El botón **Probar la
clave y leer la cuenta** lo lee todo a la vez e indica lo que la clave puede ver.

## Dispositivos

| Dispositivo        | Función     | Unidad                                                                   |
| ------------------ | ----------- | ------------------------------------------------------------------------ |
| Cartera            | Saldo       | bitcoin, ethereum, litecoin, dogecoin, euro, dólar, libra, si no ninguna |
| Cartera            | Valor       | la divisa de valoración (euro, dólar, libra, si no ninguna)              |
| Total              | Valor total | la divisa de valoración                                                  |
| Cotización seguida | Cotización  | la divisa de cotización                                                  |

Una cartera vaciada después de crearla sigue mostrando 0. Cambiar la divisa de valoración cambia la unidad de
los valores (Gladys propone actualizar los dispositivos) y crea nuevos dispositivos de cotización (`BTC/USD` no
es `BTC/EUR`).

## Widget de panel

Añada el widget **Coinbase** a un panel. Muestra el total, las carteras de mayor a menor (8 como máximo, con el
nombre dado en Gladys una vez creadas; toque una fila para ver el disponible, el importe retenido y la
cotización) y las cotizaciones seguidas. En los ajustes del widget, **Bloques mostrados** oculta el total, las
carteras o las cotizaciones: deje solo las cotizaciones en una pantalla que vean sus invitados.

## Desencadenante de escena

**Coinbase: saldo modificado**, con dos filtros opcionales: el sentido (sube, baja) y la divisa (`BTC`).
Variables: divisa, nombre de la cartera, variación en la divisa, nuevo saldo, variación y nuevo valor en la
divisa de valoración, y una frase lista para usar. El filtro de divisa se escribe en mayúsculas (`BTC`, no `btc`). Los saldos se guardan en el almacenamiento de la integración:
un cambio ocurrido mientras Gladys estaba detenido se indica una vez al reiniciar. La primera lectura de una
clave es el punto de partida y no activa nada.

## Acciones de escena

- **Coinbase: leer la cuenta**: el total y cada cartera en una frase, el total como número.
- **Coinbase: leer una cotización**: cualquier cotización, seguida o no (`SOL`, `ETH-USD`), como número y como
  frase.

## Ejemplos de escenas

- Cuando el saldo de BTC suba, enviar un mensaje con la variable «Frase para enviar o leer».
- Cada lunes a las 8:00, leer la cuenta en voz alta con la acción «leer la cuenta».
- Cuando la cotización BTC/EUR supere 60 000, enviar un mensaje (una condición sobre el dispositivo de
  cotización).

## Privacidad y seguridad

- La clave privada es un campo secreto: Gladys nunca la vuelve a mostrar. La integración no la escribe ni en
  sus registros ni en su almacenamiento.
- Su almacenamiento (`/data`) solo guarda un hash del nombre de la clave y el último saldo de cada cartera.
- Solo se leen tres direcciones de `api.coinbase.com`: las cotizaciones, los permisos de la clave y las carteras.
  Nunca se escribe nada en Coinbase.
- Una clave capaz de operar o transferir se rechaza, y la cuenta no se lee con ella.

## Fuente de datos, condiciones y límites de uso

Los datos proceden de la [API de Coinbase](https://docs.cdp.coinbase.com): las cotizaciones públicas de la
aplicación Coinbase (`/v2/exchange-rates`, 10 000 solicitudes por hora y dirección) y las direcciones de cuenta
de Advanced Trade (30 solicitudes por segundo y clave). Una lectura hace una solicitud por divisa de cotización,
más dos firmadas con una clave: muy por debajo de los límites. Las cotizaciones son indicativas, no para operar.
Uso sujeto a las [condiciones de Coinbase](https://www.coinbase.com/legal/user_agreement). Sin afiliación con
Coinbase.

## Solución de problemas

- **«Coinbase rechaza la clave de API»**: compruebe el nombre de la clave (el ID completo) y la clave privada, y
  que la clave no se haya eliminado. El reloj del equipo de Gladys debe estar en hora (la firma vale dos
  minutos).
- **«Esta clave de API puede operar o transferir fondos»**: cree una nueva clave solo con View.
- **«La clave de API no se puede leer»**: pegue de nuevo la clave privada, completa; pegar el archivo JSON
  también funciona.
- **Falta una cartera**: solo se ofrecen las carteras no vacías del portfolio elegido para la clave.
- **Un valor muestra «–»**: Coinbase no da cotización de esta divisa en la divisa de valoración; el total no la
  cuenta.
- Registros detallados: ajuste `LOG_LEVEL=debug` en la integración.

## Límites

- Un solo portfolio: aquel para el que se creó la clave.
- Los importes en staking y los activos fuera de las carteras de la aplicación Coinbase (aplicación Coinbase
  Wallet, bóvedas de otros portfolios) no se cuentan.
- Sin órdenes, sin historial de transacciones, sin alerta de cotización propia (use una condición de escena sobre
  un dispositivo de cotización).
- Desarrollada sin cuenta de Coinbase: sus comentarios son bienvenidos en el foro o en los issues.

'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import FamilyIcon from '@mui/icons-material/FamilyRestroomOutlined';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import GroupAddIcon from '@mui/icons-material/GroupAddOutlined';
import KeyIcon from '@mui/icons-material/VpnKeyOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import PhoneIcon from '@mui/icons-material/PhoneOutlined';
import SchoolIcon from '@mui/icons-material/SchoolOutlined';
import SearchIcon from '@mui/icons-material/Search';
import type { AlumnoListado, FamiliaListada } from '@escuela/dominio';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Iniciales,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Seccion,
  Tabla,
  useAviso,
  usePermisos,
  type GridColDef,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { esProhibido, gobiernoFamilias, gobiernoPadron } from '../../lib/api';

import {
  aFilas,
  contar,
  filtrar,
  numero,
  type FilaFamilia,
} from './_piezas/censo';
import { useFiltros } from './_piezas/filtros';
import { FichaDeFamilia } from './_piezas/ficha-familia';
import { NuevaFamilia, NuevoTutor, VincularTutor } from './_piezas/formularios';

/* ══════════════════════════════════════════════════════════════════════════
   FAMILIAS

   ── Lo que había ──

   Tres formularios siempre abiertos y apilados, los tres compartiendo el mismo
   `familiaId` sin que se notara, y debajo 138 tarjetas de texto plano. Cada
   tarjeta imprimía esto, literal, en la cara de la secretaria:

       familiaId cmtndnbe4000036gbfditpxja — úsalo al crear alumnos
       (POST /tenants/:id/alumnos).

   Un identificador de veinticinco caracteres y una ruta REST, con la
   instrucción implícita de copiarlo a mano a otra pantalla. La primera errata
   da de alta al niño en la familia equivocada, y a partir de ahí las entradas
   y salidas se le avisan a otra gente.

   El puente ahora es un botón: «Dar de alta a un hijo» abre Alumnos con esta
   familia ya elegida. Nadie copia nada, y el identificador no se enseña.

   ── Lo que contesta esta ──

     1. ¿Quién responde por este niño?    → la ficha, hijo por hijo, con parentesco
     2. ¿Cómo lo contacto?                → teléfono y correo, pulsables
     3. ¿Qué hijos tiene en el colegio?   → la columna y la ficha
     4. ¿Quién no puede entrar al portal? → indicador, columna y filtro propio

   Lo cuarto es lo que la pantalla vieja escondía en un « · sin usuario» al
   final de una línea gris. En este plantel son 231 de 232 adultos: no es un
   detalle, es la razón por la que nadie autoriza el rostro de su hijo.
   ══════════════════════════════════════════════════════════════════════════ */

const OPCIONES_FALTA = [
  { valor: 'todas', etiqueta: 'Todas las familias' },
  { valor: 'sin-portal', etiqueta: 'Con adultos sin acceso al portal' },
  { valor: 'hijos-sin-tutor', etiqueta: 'Con hijos sin nadie vinculado' },
  { valor: 'sin-tutores', etiqueta: 'Sin ningún adulto' },
  { valor: 'sin-hijos', etiqueta: 'Sin hijos dados de alta' },
] as const;

export function PantallaFamilias() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const avisos = useAviso();
  const { criterios, fijar, limpiar, hayFiltros, fichaId, abrirFicha, cerrarFicha } = useFiltros();
  const tenantId = yo?.tenantId ?? null;

  const [familias, setFamilias] = React.useState<FamiliaListada[] | null>(null);
  const [padron, setPadron] = React.useState<AlumnoListado[]>([]);
  const [hayPadron, setHayPadron] = React.useState(true);
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);

  const [nuevaFamilia, setNuevaFamilia] = React.useState(false);
  /* Los diálogos guardan el ID de la familia, no la fila.
     Con la fila guardada, «agregar adulto» dos veces seguidas trabajaba sobre
     la copia con la que se abrió el diálogo la primera vez: el adulto recién
     creado no aparecía y el desplegable de vincular se quedaba corto. */
  const [tutorEnId, setTutorEnId] = React.useState<string | null>(null);
  const [vincularEnId, setVincularEnId] = React.useState<string | null>(null);

  /* ── Carga ─────────────────────────────────────────────────────────────
     `/familias` es la pantalla. `/alumnos` es lo que permite decir QUIÉN
     responde por cada niño —las relaciones no vienen en `/familias`— y
     responde 403 a RECEPCION, que sí puede ver familias. Por eso va aparte:
     su ausencia degrada la ficha, no la vacía. */

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      setFamilias(await gobiernoFamilias.listar(tenantId));
    } catch (e) {
      setFamilias(null);
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId]);

  const cargarPadron = React.useCallback(async () => {
    if (!tenantId) return;
    try {
      setPadron(await gobiernoPadron.alumnos(tenantId));
      setHayPadron(true);
    } catch {
      setPadron([]);
      setHayPadron(false);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
    void cargarPadron();
  }, [cargar, cargarPadron]);

  /* ── Derivados ─────────────────────────────────────────────────────── */

  const todas = React.useMemo(
    () => aFilas(familias ?? [], padron, hayPadron),
    [familias, padron, hayPadron],
  );
  const recuento = React.useMemo(() => contar(todas), [todas]);
  const filtradas = React.useMemo(() => filtrar(todas, criterios), [todas, criterios]);
  const porId = React.useCallback(
    (id: string | null) => (id ? (todas.find((f) => f.id === id) ?? null) : null),
    [todas],
  );
  const ficha = porId(fichaId);
  const tutorEn = porId(tutorEnId);
  const vincularEn = porId(vincularEnId);

  async function recargar() {
    await Promise.all([cargar(), cargarPadron()]);
  }

  /* ── Columnas ──────────────────────────────────────────────────────── */

  const columnas: GridColDef<FilaFamilia>[] = [
    {
      field: 'nombre',
      headerName: 'Familia',
      flex: 1.3,
      minWidth: 210,
      display: 'flex',
      renderCell: (p) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Iniciales nombre={p.row.nombre} tamano={28} />
          <Typography variant="body2" noWrap title={p.row.nombre}>
            {p.row.nombre}
          </Typography>
        </Stack>
      ),
    },
    {
      field: 'contacto',
      headerName: 'A quién llamar',
      flex: 1.2,
      minWidth: 200,
      display: 'flex',
      valueGetter: (_v, row) => row.contacto?.nombre ?? '',
      renderCell: (p) => {
        const c = p.row.contacto;
        if (!c) {
          return <Chip size="small" color="error" label="Sin adultos" />;
        }
        return (
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" noWrap title={c.nombre}>
              {c.nombre}
            </Typography>
            {c.telefono && (
              <Typography
                variant="caption"
                sx={{ color: 'var(--ae-texto-suave)', display: 'inline-flex', gap: 0.5 }}
              >
                <PhoneIcon fontSize="inherit" /> {c.telefono}
              </Typography>
            )}
          </Box>
        );
      },
    },
    {
      field: 'tutores',
      headerName: 'Adultos',
      width: 100,
      type: 'number',
      valueGetter: (_v, row) => row.tutores.length,
    },
    {
      field: 'hijos',
      headerName: 'Hijos',
      width: 110,
      type: 'number',
      display: 'flex',
      valueGetter: (_v, row) => row.hijos.length,
      renderCell: (p) =>
        p.row.hijos.length === 0 ? (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
            ninguno
          </Typography>
        ) : (
          <Tooltip title={p.row.hijos.map((h) => h.nombre).join(' · ')}>
            <span className="ae-cifras">{numero(p.row.hijos.length)}</span>
          </Tooltip>
        ),
    },
    {
      field: 'conPortal',
      headerName: 'Acceso al portal',
      width: 180,
      display: 'flex',
      renderCell: (p) => {
        const total = p.row.tutores.length;
        if (total === 0) return <span />;
        if (p.row.conPortal === total) {
          return <Chip size="small" color="success" variant="outlined" label="Todos entran" />;
        }
        return (
          <Tooltip title="Sin acceso no reciben avisos, no autorizan el rostro desde casa y no pueden pagar en línea.">
            <Chip
              size="small"
              color={p.row.conPortal === 0 ? 'warning' : 'default'}
              variant="outlined"
              label={
                p.row.conPortal === 0
                  ? total === 1
                    ? 'Sin acceso'
                    : 'Ninguno entra'
                  : `${p.row.conPortal} de ${total}`
              }
            />
          </Tooltip>
        );
      },
    },
    {
      field: 'hijosSinTutor',
      headerName: 'Pendiente',
      width: 170,
      display: 'flex',
      renderCell: (p) =>
        p.row.hijosSinTutor > 0 ? (
          <Tooltip title="Hay hijos en esta familia a los que no se vinculó ningún adulto.">
            <Chip
              size="small"
              color="error"
              label={
                p.row.hijosSinTutor === 1
                  ? 'Un hijo sin nadie'
                  : `${p.row.hijosSinTutor} hijos sin nadie`
              }
            />
          </Tooltip>
        ) : (
          <span />
        ),
    },
    {
      field: 'ficha',
      headerName: 'Ficha',
      width: 100,
      sortable: false,
      display: 'flex',
      // Botón de verdad: la rejilla no activa filas con el teclado, y sin esto
      // la ficha sería inalcanzable sin ratón.
      renderCell: (p) => (
        <Button size="small" onClick={() => abrirFicha(p.row.id)}>
          Ver
        </Button>
      ),
    },
  ];

  /* ── Puertas cerradas ──────────────────────────────────────────────── */

  if (!permisos.puedeVerFamilias) {
    return (
      <Pagina titulo="Familias">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Tu cuenta no ve el censo de familias"
          descripcion={
            permisos.esTutor
              ? 'El censo del colegio es para el personal del plantel. Lo tuyo está en Familia: ahí ves a tus hijos, sus autorizaciones y sus pagos.'
              : 'El censo lo llevan dirección y las secretarías.'
          }
          accion={
            permisos.esTutor ? (
              <Button component={Link} href="/familia" variant="contained">
                Ir a Familia
              </Button>
            ) : undefined
          }
        />
      </Pagina>
    );
  }

  const censoVacio = !cargando && (familias?.length ?? 0) === 0;
  const permisoDenegado = esProhibido(error);

  /* Ver el censo y modificarlo no es lo mismo: `FamiliasController` deja mirar
     a DOCENTE y a RECEPCION, pero crear familia, alta de adulto y vínculo son
     ADMIN, DIRECTOR y OPERADOR. `usePermisos` no tiene todavía una capacidad
     para esto y `components/ui/permisos.ts` es de todos, así que se calcula
     aquí; si algún día se añade allí, esta línea se borra. */
  const puedeGestionar =
    permisos.esSuperAdmin ||
    permisos.rol === 'ADMIN' ||
    permisos.rol === 'DIRECTOR' ||
    permisos.rol === 'OPERADOR';

  return (
    <Pagina
      titulo="Familias"
      descripcion="Quién responde por cada niño del plantel, cómo se le localiza y quién puede entrar al portal para autorizar el rostro de su hijo y pagar la colegiatura."
      acciones={
        puedeGestionar ? (
          <Button
            variant="contained"
            startIcon={<GroupAddIcon />}
            onClick={() => setNuevaFamilia(true)}
            disabled={cargando}
          >
            Crear familia
          </Button>
        ) : undefined
      }
    >
      {error != null && (
        <EstadoError error={error} onReintentar={permisoDenegado ? undefined : () => void cargar()} />
      )}

      {!hayPadron && !cargando && (
        <Alert severity="info">
          Tu cuenta no puede consultar el padrón de alumnos, así que no se puede decir qué adulto
          responde por cada niño. Los datos de contacto y el acceso al portal sí son correctos.
        </Alert>
      )}

      {/* ── Indicadores ─────────────────────────────────────────────── */}
      <FilaKpis>
        {cargando ? (
          <KpisEsqueleto n={4} />
        ) : (
          <>
            <Kpi
              etiqueta="Familias"
              valor={numero(recuento.familias)}
              tono="marca"
              icono={<FamilyIcon />}
              ayuda={
                recuento.sinHijos > 0
                  ? `${numero(recuento.sinHijos)} todavía sin hijos dados de alta`
                  : 'todas con al menos un hijo en el colegio'
              }
            />
            <Kpi
              etiqueta="Adultos responsables"
              valor={numero(recuento.tutores)}
              icono={<SchoolIcon />}
              ayuda={
                recuento.familias > 0
                  ? `${(recuento.tutores / recuento.familias).toFixed(1)} por familia de media`
                  : 'sin familias todavía'
              }
            />
            <Kpi
              etiqueta="Sin acceso al portal"
              valor={numero(recuento.sinPortal)}
              tono={recuento.sinPortal > 0 ? 'aviso' : 'exito'}
              icono={<KeyIcon />}
              ayuda={
                recuento.sinPortal === 0
                  ? `los ${numero(recuento.tutores)} adultos pueden entrar`
                  : `de ${numero(recuento.tutores)} adultos${recuento.portalDesactivado > 0 ? ` · ${numero(recuento.portalDesactivado)} desactivados aparte` : ''}`
              }
              detalle="Sin acceso al portal, un adulto no recibe los avisos del colegio, no puede autorizar el uso del rostro de su hijo desde casa y no puede pagar en línea. Es el atasco que deja los consentimientos sin firmar."
            />
            <Kpi
              etiqueta="Hijos sin nadie vinculado"
              valor={hayPadron ? numero(recuento.hijosSinTutor) : '—'}
              tono={recuento.hijosSinTutor > 0 ? 'peligro' : 'exito'}
              icono={<FamilyIcon />}
              ayuda={
                !hayPadron
                  ? 'tu cuenta no puede consultarlo'
                  : recuento.hijosSinTutor === 0
                    ? `los ${numero(recuento.hijos)} hijos tienen a alguien vinculado`
                    : `de ${numero(recuento.hijos)} hijos en el colegio`
              }
              detalle="Estar en la misma familia no basta: la relación tutor–alumno es la que dice a quién llama la caseta y quién puede autorizar el uso del rostro del menor."
            />
          </>
        )}
      </FilaKpis>

      {/* ── Filtros ─────────────────────────────────────────────────── */}
      <Card component="search" aria-label="Buscador de familias">
        <CardContent>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
            }}
          >
            <TextField
              size="small"
              label="Buscar familia, adulto, alumno, correo o teléfono"
              fullWidth
              value={criterios.busqueda}
              onChange={(e) => fijar({ busqueda: e.target.value })}
              InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
              helperText="Sin acentos también encuentra: «gomez» da con Gómez."
            />
            <TextField
              select
              size="small"
              label="Qué falta"
              fullWidth
              value={criterios.falta}
              onChange={(e) => fijar({ falta: e.target.value })}
              helperText="Las listas de trabajo de la secretaría."
            >
              {OPCIONES_FALTA.map((o) => (
                <MenuItem key={o.valor} value={o.valor}>
                  {o.etiqueta}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          {hayFiltros && (
            <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: 'wrap', gap: 1 }}>
              <Button size="small" startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                Quitar filtros
              </Button>
              <Chip
                size="small"
                variant="outlined"
                label={`${numero(filtradas.length)} de ${numero(todas.length)} familias`}
              />
            </Stack>
          )}
        </CardContent>
      </Card>

      {/* ── La tabla ────────────────────────────────────────────────── */}
      {cargando ? (
        <Cargando etiqueta="Cargando el censo de familias…" alto={320} />
      ) : censoVacio && !error ? (
        <EstadoVacio
          icono={<FamilyIcon />}
          titulo="Todavía no hay ninguna familia"
          descripcion="El plantel se construye de arriba abajo: primero la familia, después los adultos que responden por ella —que reciben su acceso al portal en el mismo paso— y por último los hijos. Hasta que exista una familia no se puede dar de alta a ningún alumno."
          accion={
            puedeGestionar ? (
              <Button
                variant="contained"
                startIcon={<GroupAddIcon />}
                onClick={() => setNuevaFamilia(true)}
              >
                Crear la primera familia
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Seccion
          titulo="Censo"
          // Los hijos se cuentan sobre la SELECCIÓN, no sobre el plantel: con
          // un filtro puesto, «1 de 138 familias · 202 hijos» mezcla dos
          // ámbitos en la misma frase y no se sabe a cuál pertenece cada cifra.
          descripcion={`${numero(filtradas.length)} de ${numero(todas.length)} familias · ${numero(
            filtradas.reduce((s, f) => s + f.hijos.length, 0),
          )} hijos`}
        >
          <Tabla
            filas={filtradas}
            columnas={columnas}
            etiqueta="Censo de familias del plantel"
            porPagina={25}
            onClicFila={(f) => abrirFicha(f.id)}
            vacio={{
              titulo: 'Ninguna familia coincide',
              descripcion:
                'Con estos filtros no queda nada que enseñar. Quítalos para ver el censo completo.',
              accion: (
                <Button startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                  Quitar filtros
                </Button>
              ),
            }}
          />
        </Seccion>
      )}

      {/* ── Ficha y formularios ─────────────────────────────────────── */}
      <FichaDeFamilia
        familia={ficha}
        puedeGestionar={puedeGestionar}
        hayPadron={hayPadron}
        onCerrar={cerrarFicha}
        onAgregarTutor={() => setTutorEnId(fichaId)}
        onVincular={() => setVincularEnId(fichaId)}
      />

      <NuevaFamilia
        abierto={nuevaFamilia}
        tenantId={tenantId}
        onCerrar={() => setNuevaFamilia(false)}
        onCreada={(n) => {
          setNuevaFamilia(false);
          avisos.exito(`${n} ya existe. Ahora agrégale el adulto que responde por ella.`);
          void recargar();
        }}
      />

      <NuevoTutor
        familia={tutorEn}
        tenantId={tenantId}
        onCerrar={() => setTutorEnId(null)}
        onCreado={(n) => {
          setTutorEnId(null);
          avisos.exito(`${n} ya puede entrar al portal con el correo que registraste.`);
          void recargar();
        }}
      />

      <VincularTutor
        familia={vincularEn}
        tenantId={tenantId}
        onCerrar={() => setVincularEnId(null)}
        onVinculado={(texto) => {
          setVincularEnId(null);
          avisos.exito(texto);
          void recargar();
        }}
      />
    </Pagina>
  );
}

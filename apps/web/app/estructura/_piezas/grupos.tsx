'use client';

import * as React from 'react';
import { Box, Button, Card, Chip, IconButton, Stack, Tooltip, Typography, useMediaQuery } from '@mui/material';
import EditIcon from '@mui/icons-material/EditOutlined';
import ArchiveIcon from '@mui/icons-material/Inventory2Outlined';
import UnarchiveIcon from '@mui/icons-material/Unarchive';
import { Tabla, type GridColDef } from '../../../components/ui';
import type { GrupoDeEstructura } from '../../../lib/api';
import { ETIQUETA_NIVEL, ocupacion, porQueNoSeArchiva } from './formulario';

/**
 * Los grupos del ciclo elegido. En escritorio, una tabla con nivel, cupo y alumnos; en el teléfono, una tarjeta por
 * grupo con lo mismo y los botones a la mano (nada de desplazarse de lado). Los botones de archivar dicen por qué
 * están apagados: un grupo con alumnos o cursos no se archiva, y quien lo ve sabe qué mover antes.
 */

interface Acciones {
  ocupado: boolean;
  onEditar: (g: GrupoDeEstructura) => void;
  onArchivar: (g: GrupoDeEstructura) => void;
  onRestaurar: (g: GrupoDeEstructura) => void;
  /** Un ciclo cerrado ya no admite cambios. */
  cerrado: boolean;
}

function Botones({ g, a }: { g: GrupoDeEstructura; a: Acciones }) {
  const archivado = Boolean(g.archivadoEn);
  const motivo = archivado ? null : porQueNoSeArchiva(g);
  return (
    <Stack direction="row" spacing={0.5} alignItems="center">
      {!archivado && (
        <Tooltip title={a.cerrado ? 'El ciclo está cerrado' : 'Cambiar grado, letra, carrera o cupo'}>
          <span>
            <IconButton
              size="small"
              disabled={a.ocupado || a.cerrado}
              onClick={() => a.onEditar(g)}
              aria-label={`Editar ${g.nombre}`}
            >
              <EditIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      )}
      {archivado ? (
        <Tooltip title={a.cerrado ? 'El ciclo está cerrado' : 'Sacarlo del archivo'}>
          <span>
            <IconButton
              size="small"
              disabled={a.ocupado || a.cerrado}
              onClick={() => a.onRestaurar(g)}
              aria-label={`Restaurar ${g.nombre}`}
            >
              <UnarchiveIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      ) : (
        <Tooltip title={motivo ?? 'Archivar: sale de las listas y no se borra nada'}>
          <span>
            <IconButton
              size="small"
              disabled={a.ocupado || a.cerrado || motivo !== null}
              onClick={() => a.onArchivar(g)}
              aria-label={`Archivar ${g.nombre}`}
            >
              <ArchiveIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      )}
    </Stack>
  );
}

/**
 * En el teléfono el detalle va como texto corrido, no como fichas: el nivel, los alumnos y los cursos en una línea
 * (el nombre del grupo ya dice el nivel) y la carrera, que es larga, en la suya. Con fichas, cada una arrancaba donde
 * terminaba la anterior y los bordes izquierdos de un renglón a otro quedaban a 2 o 3 px de distancia.
 */
function DetalleTelefono({ g }: { g: GrupoDeEstructura }) {
  const o = ocupacion(g);
  const alumnos = `${o.texto} ${g.cupo === null ? (g.alumnos === 1 ? 'alumno' : 'alumnos') : 'alumnos'}`;
  return (
    <Stack spacing={0.25} sx={{ mt: 0.5 }}>
      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
        {ETIQUETA_NIVEL[g.nivel]}
        {' · '}
        <Box
          component="span"
          sx={o.lleno ? { color: 'warning.main', fontWeight: 700 } : undefined}
        >
          {alumnos}
          {o.lleno ? ' · lleno' : ''}
        </Box>
        {g.cursos > 0 ? ` · ${g.cursos === 1 ? '1 curso' : `${g.cursos} cursos`}` : ''}
      </Typography>
      {g.programa && (
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
          {g.programa}
        </Typography>
      )}
      {g.archivadoEn && (
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          Archivado
        </Typography>
      )}
    </Stack>
  );
}

export function ListaDeGrupos({
  grupos,
  cerrado,
  ocupado,
  vacio,
  onEditar,
  onArchivar,
  onRestaurar,
}: {
  grupos: readonly GrupoDeEstructura[];
  cerrado: boolean;
  ocupado: boolean;
  vacio: { titulo: string; descripcion?: React.ReactNode; accion?: React.ReactNode };
  onEditar: (g: GrupoDeEstructura) => void;
  onArchivar: (g: GrupoDeEstructura) => void;
  onRestaurar: (g: GrupoDeEstructura) => void;
}) {
  const esTelefono = useMediaQuery('(max-width:599.95px)');
  const acciones: Acciones = { ocupado, onEditar, onArchivar, onRestaurar, cerrado };

  if (esTelefono) {
    return grupos.length === 0 ? (
      <Card variant="outlined">
        <Box sx={{ p: 2 }}>
          <Typography variant="body1" sx={{ fontWeight: 600 }}>
            {vacio.titulo}
          </Typography>
          {vacio.descripcion && (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mt: 0.5 }}>
              {vacio.descripcion}
            </Typography>
          )}
          {vacio.accion && <Box sx={{ mt: 1.5 }}>{vacio.accion}</Box>}
        </Box>
      </Card>
    ) : (
      <Card variant="outlined">
        <Box component="ul" aria-label="Grupos del ciclo" sx={{ listStyle: 'none', p: 0, m: 0 }}>
          {grupos.map((g, i) => (
            <Box
              component="li"
              key={g.id}
              sx={{
                px: 2,
                py: 1.5,
                borderTop: i ? '1px solid var(--ae-borde)' : 'none',
                color: g.archivadoEn ? 'var(--ae-texto-suave)' : 'inherit',
              }}
            >
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                <Typography variant="body1" sx={{ fontWeight: 700, overflowWrap: 'anywhere', minWidth: 0 }}>
                  {g.nombre}
                </Typography>
                <Botones g={g} a={acciones} />
              </Stack>
              <DetalleTelefono g={g} />
            </Box>
          ))}
        </Box>
      </Card>
    );
  }

  const columnas: GridColDef<GrupoDeEstructura>[] = [
    {
      field: 'nombre',
      headerName: 'Grupo',
      flex: 1,
      minWidth: 200,
      renderCell: (p) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Typography variant="body2" noWrap title={p.row.nombre} sx={{ fontWeight: 600 }}>
            {p.row.nombre}
          </Typography>
          {p.row.archivadoEn && <Chip size="small" label="Archivado" />}
        </Stack>
      ),
    },
    {
      field: 'nivel',
      headerName: 'Nivel',
      width: 130,
      valueGetter: (_, row) => ETIQUETA_NIVEL[row.nivel],
    },
    {
      field: 'programa',
      headerName: 'Carrera',
      // «Ingeniería en Sistemas Computacionales» cabe entera: un nombre cortado con «…» no se puede leer.
      width: 300,
      valueGetter: (_, row) => row.programa ?? '',
      renderCell: (p) =>
        p.row.programa ? <span title={p.row.programa}>{p.row.programa}</span> : <span aria-label="Sin carrera">—</span>,
    },
    {
      field: 'alumnos',
      headerName: 'Alumnos',
      width: 130,
      type: 'number',
      align: 'right',
      headerAlign: 'right',
      renderCell: (p) => {
        const o = ocupacion(p.row);
        return (
          <Typography variant="body2" sx={{ color: o.lleno ? 'warning.main' : 'inherit', fontWeight: o.lleno ? 700 : 400 }}>
            {o.texto}
            {o.lleno ? ' · lleno' : ''}
          </Typography>
        );
      },
    },
    { field: 'cursos', headerName: 'Cursos', width: 100, type: 'number', align: 'right', headerAlign: 'right' },
    {
      field: 'acciones',
      headerName: 'Gestionar',
      width: 130,
      sortable: false,
      align: 'right',
      headerAlign: 'right',
      renderCell: (p) => <Botones g={p.row} a={acciones} />,
    },
  ];

  return (
    <Tabla
      filas={grupos}
      columnas={columnas}
      etiqueta="Grupos del ciclo"
      porPagina={25}
      secundarias={['cursos', 'programa', 'nivel']}
      vacio={vacio}
    />
  );
}

/** Para un botón suelto de «Ver archivados» con su cuenta. */
export function BotonArchivados({
  cuantos,
  viendo,
  onCambiar,
}: {
  cuantos: number;
  viendo: boolean;
  onCambiar: () => void;
}) {
  if (cuantos === 0 && !viendo) return null;
  return (
    <Button size="small" onClick={onCambiar} aria-pressed={viendo}>
      {viendo ? 'Ocultar los archivados' : `Ver archivados (${cuantos})`}
    </Button>
  );
}

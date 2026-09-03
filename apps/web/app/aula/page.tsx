'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  Link as MuiLink,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

const STAFF = new Set(['ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN']);

export default function AulaPage() {
  const yo = useUsuario();
  const puedeCrear = yo?.rol ? STAFF.has(yo.rol) : false;

  const [cursos, setCursos] = React.useState<any[]>([]);
  const [grupos, setGrupos] = React.useState<any[]>([]);
  const [cursoId, setCursoId] = React.useState<string | null>(null);
  const [detalle, setDetalle] = React.useState<any | null>(null);
  const [tareaId, setTareaId] = React.useState<string | null>(null);
  const [comentarios, setComentarios] = React.useState<any[]>([]);

  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [ok, setOk] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);

  const [nuevoCurso, setNuevoCurso] = React.useState({ nombre: '', grupoId: '' });
  const [nuevaTarea, setNuevaTarea] = React.useState({ titulo: '', descripcion: '', venceEn: '' });
  const [nuevoMaterial, setNuevoMaterial] = React.useState({ titulo: '', url: '' });
  const [nuevoComentario, setNuevoComentario] = React.useState('');
  const [hijosTutor, setHijosTutor] = React.useState<any[]>([]);
  const [alumnoEntregaId, setAlumnoEntregaId] = React.useState('');

  const recargarCursos = React.useCallback(async () => {
    if (!yo?.tenantId) return;
    setCargando(true);
    setError(null);
    try {
      const [lista, gs] = await Promise.all([
        api.escuela.cursos(yo.tenantId),
        puedeCrear ? api.escuela.grupos(yo.tenantId) : Promise.resolve([]),
      ]);
      setCursos(lista);
      setGrupos(gs);
      if (!cursoId && lista[0]) setCursoId(lista[0].id);
    } catch (e) {
      setError((e as Error).message);
      setCursos([]);
    } finally {
      setCargando(false);
    }
  }, [yo?.tenantId, puedeCrear, cursoId]);

  React.useEffect(() => {
    void recargarCursos();
  }, [yo?.tenantId]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!yo?.tenantId || !cursoId) {
      setDetalle(null);
      return;
    }
    let cancel = false;
    api.escuela
      .curso(yo.tenantId, cursoId)
      .then((d) => {
        if (!cancel) {
          setDetalle(d);
          setTareaId((prev) => {
            if (prev && d.tareas?.some((t: any) => t.id === prev)) return prev;
            return d.tareas?.[0]?.id ?? null;
          });
        }
      })
      .catch((e) => {
        if (!cancel) setError((e as Error).message);
      });
    return () => {
      cancel = true;
    };
  }, [yo?.tenantId, cursoId]);

  React.useEffect(() => {
    if (!yo?.tenantId || !tareaId) {
      setComentarios([]);
      return;
    }
    let cancel = false;
    api.escuela
      .comentarios(yo.tenantId, tareaId)
      .then((c) => {
        if (!cancel) setComentarios(c);
      })
      .catch(() => {
        if (!cancel) setComentarios([]);
      });
    return () => {
      cancel = true;
    };
  }, [yo?.tenantId, tareaId]);

  React.useEffect(() => {
    if (!yo?.tenantId || yo.rol !== 'TUTOR') {
      setHijosTutor([]);
      return;
    }
    let cancel = false;
    api.familia
      .hijos(yo.tenantId)
      .then((h) => {
        if (cancel) return;
        setHijosTutor(h);
        setAlumnoEntregaId((prev) => prev || h[0]?.id || '');
      })
      .catch(() => {
        if (!cancel) setHijosTutor([]);
      });
    return () => {
      cancel = true;
    };
  }, [yo?.tenantId, yo?.rol]);

  async function crearCurso(e: React.FormEvent) {
    e.preventDefault();
    if (!yo?.tenantId) return;
    setEnviando(true);
    setError(null);
    setOk(null);
    try {
      const c = await api.escuela.crearCurso(yo.tenantId, {
        nombre: nuevoCurso.nombre.trim(),
        grupoId: nuevoCurso.grupoId,
      });
      setNuevoCurso({ nombre: '', grupoId: '' });
      setOk('Curso creado');
      await recargarCursos();
      setCursoId(c.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  async function crearTarea(e: React.FormEvent) {
    e.preventDefault();
    if (!yo?.tenantId || !cursoId) return;
    setEnviando(true);
    setError(null);
    setOk(null);
    try {
      const t = await api.escuela.crearTarea(yo.tenantId, cursoId, {
        titulo: nuevaTarea.titulo.trim(),
        descripcion: nuevaTarea.descripcion,
        venceEn: nuevaTarea.venceEn || undefined,
      });
      setNuevaTarea({ titulo: '', descripcion: '', venceEn: '' });
      setOk('Tarea creada');
      const d = await api.escuela.curso(yo.tenantId, cursoId);
      setDetalle(d);
      setTareaId(t.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  async function agregarMaterial(e: React.FormEvent) {
    e.preventDefault();
    if (!yo?.tenantId || !cursoId) return;
    setEnviando(true);
    setError(null);
    setOk(null);
    try {
      await api.escuela.agregarMaterial(yo.tenantId, cursoId, {
        titulo: nuevoMaterial.titulo.trim(),
        url: nuevoMaterial.url.trim(),
      });
      setNuevoMaterial({ titulo: '', url: '' });
      setOk('Material agregado (solo URL)');
      setDetalle(await api.escuela.curso(yo.tenantId, cursoId));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  async function publicarComentario(e: React.FormEvent) {
    e.preventDefault();
    if (!yo?.tenantId || !tareaId || !nuevoComentario.trim()) return;
    setEnviando(true);
    setError(null);
    try {
      await api.escuela.comentar(yo.tenantId, tareaId, { cuerpo: nuevoComentario.trim() });
      setNuevoComentario('');
      setComentarios(await api.escuela.comentarios(yo.tenantId, tareaId));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  async function marcarEntrega(e: React.FormEvent) {
    e.preventDefault();
    if (!yo?.tenantId || !tareaId || !alumnoEntregaId) return;
    setEnviando(true);
    setError(null);
    setOk(null);
    try {
      await api.escuela.entregar(yo.tenantId, tareaId, alumnoEntregaId);
      setOk('Entrega registrada');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  function nombreAutor(c: any) {
    return c.autorTutor?.nombre ?? c.autorUsuario?.nombre ?? 'Sin autor';
  }

  if (!yo?.tenantId) {
    return (
      <Alert severity="warning">Necesitas un usuario con colegio asignado para ver el aula.</Alert>
    );
  }

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h4">Aula</Typography>
        <Typography variant="body2" color="text.secondary">
          Cursos, materiales (URL), tareas y comentarios. No es SCORM ni Google Classroom.
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {ok && (
        <Alert severity="success" onClose={() => setOk(null)}>
          {ok}
        </Alert>
      )}

      {cargando && (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
          <CircularProgress />
        </Box>
      )}

      {!cargando && cursos.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">
              {puedeCrear
                ? 'Aún no hay cursos. Crea el primero con un grupo del ciclo escolar.'
                : 'Todavía no hay cursos publicados en este colegio.'}
            </Typography>
          </CardContent>
        </Card>
      )}

      {puedeCrear && (
        <Card variant="outlined">
          <CardContent>
            <Typography variant="h6" sx={{ mb: 1 }}>
              Nuevo curso
            </Typography>
            <Box component="form" onSubmit={crearCurso}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="Nombre"
                  required
                  fullWidth
                  value={nuevoCurso.nombre}
                  onChange={(e) => setNuevoCurso((s) => ({ ...s, nombre: e.target.value }))}
                />
                <TextField
                  select
                  label="Grupo"
                  required
                  fullWidth
                  value={nuevoCurso.grupoId}
                  onChange={(e) => setNuevoCurso((s) => ({ ...s, grupoId: e.target.value }))}
                >
                  {grupos.length === 0 && (
                    <MenuItem value="" disabled>
                      Sin grupos — corre el seed
                    </MenuItem>
                  )}
                  {grupos.map((g) => (
                    <MenuItem key={g.id} value={g.id}>
                      {g.nombre} ({g.ciclo?.nombre ?? g.nivel})
                    </MenuItem>
                  ))}
                </TextField>
                <Button type="submit" variant="contained" disabled={enviando || !nuevoCurso.grupoId}>
                  Crear
                </Button>
              </Stack>
            </Box>
          </CardContent>
        </Card>
      )}

      {cursos.length > 0 && (
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="stretch">
          <Card variant="outlined" sx={{ minWidth: { md: 260 }, flexShrink: 0 }}>
            <CardContent>
              <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
                Cursos
              </Typography>
              <Stack spacing={1}>
                {cursos.map((c) => (
                  <Button
                    key={c.id}
                    variant={c.id === cursoId ? 'contained' : 'outlined'}
                    onClick={() => setCursoId(c.id)}
                    sx={{ justifyContent: 'flex-start', textTransform: 'none' }}
                  >
                    <Box sx={{ textAlign: 'left' }}>
                      <Typography variant="body2">{c.nombre}</Typography>
                      <Typography variant="caption" color="inherit" sx={{ opacity: 0.8 }}>
                        {c.grupo?.nombre ?? 'Sin grupo'} · {c._count?.tareas ?? c.tareas?.length ?? 0}{' '}
                        tareas
                      </Typography>
                    </Box>
                  </Button>
                ))}
              </Stack>
            </CardContent>
          </Card>

          <Stack spacing={2} sx={{ flex: 1 }}>
            {detalle && (
              <>
                <Card variant="outlined">
                  <CardContent>
                    <Typography variant="h6">{detalle.nombre}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      Grupo {detalle.grupo?.nombre ?? '—'}
                    </Typography>

                    <Typography variant="subtitle1">Materiales</Typography>
                    {(detalle.materiales?.length ?? 0) === 0 && (
                      <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>
                        Sin materiales todavía.
                      </Typography>
                    )}
                    <Stack spacing={0.5} sx={{ mb: 2 }}>
                      {(detalle.materiales ?? []).map((m: any) => (
                        <MuiLink key={m.id} href={m.url} target="_blank" rel="noopener noreferrer">
                          {m.titulo}
                        </MuiLink>
                      ))}
                    </Stack>

                    {puedeCrear && (
                      <Box component="form" onSubmit={agregarMaterial}>
                        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                          <TextField
                            size="small"
                            label="Título"
                            required
                            value={nuevoMaterial.titulo}
                            onChange={(e) =>
                              setNuevoMaterial((s) => ({ ...s, titulo: e.target.value }))
                            }
                          />
                          <TextField
                            size="small"
                            label="URL"
                            type="url"
                            required
                            fullWidth
                            value={nuevoMaterial.url}
                            onChange={(e) =>
                              setNuevoMaterial((s) => ({ ...s, url: e.target.value }))
                            }
                          />
                          <Button type="submit" size="small" variant="outlined" disabled={enviando}>
                            Agregar
                          </Button>
                        </Stack>
                      </Box>
                    )}
                  </CardContent>
                </Card>

                <Card variant="outlined">
                  <CardContent>
                    <Typography variant="subtitle1" sx={{ mb: 1 }}>
                      Tareas
                    </Typography>
                    {(detalle.tareas?.length ?? 0) === 0 && (
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        Sin tareas en este curso.
                      </Typography>
                    )}
                    <Stack spacing={1} sx={{ mb: 2 }}>
                      {(detalle.tareas ?? []).map((t: any) => (
                        <Button
                          key={t.id}
                          variant={t.id === tareaId ? 'contained' : 'text'}
                          onClick={() => setTareaId(t.id)}
                          sx={{ justifyContent: 'flex-start', textTransform: 'none' }}
                        >
                          {t.titulo}
                          {t.venceEn
                            ? ` · vence ${new Date(t.venceEn).toLocaleDateString('es-MX')}`
                            : ''}
                        </Button>
                      ))}
                    </Stack>

                    {puedeCrear && (
                      <Box component="form" onSubmit={crearTarea}>
                        <Stack spacing={1}>
                          <TextField
                            size="small"
                            label="Título de la tarea"
                            required
                            value={nuevaTarea.titulo}
                            onChange={(e) =>
                              setNuevaTarea((s) => ({ ...s, titulo: e.target.value }))
                            }
                          />
                          <TextField
                            size="small"
                            label="Descripción"
                            multiline
                            minRows={2}
                            value={nuevaTarea.descripcion}
                            onChange={(e) =>
                              setNuevaTarea((s) => ({ ...s, descripcion: e.target.value }))
                            }
                          />
                          <TextField
                            size="small"
                            label="Vence"
                            type="datetime-local"
                            InputLabelProps={{ shrink: true }}
                            value={nuevaTarea.venceEn}
                            onChange={(e) =>
                              setNuevaTarea((s) => ({ ...s, venceEn: e.target.value }))
                            }
                          />
                          <Button type="submit" variant="contained" disabled={enviando}>
                            Crear tarea
                          </Button>
                        </Stack>
                      </Box>
                    )}
                  </CardContent>
                </Card>

                {tareaId && (
                  <Card variant="outlined">
                    <CardContent>
                      <Typography variant="subtitle1">Comentarios</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                        Hilo de la tarea seleccionada (docente o tutor).
                      </Typography>
                      <Divider sx={{ mb: 2 }} />
                      {comentarios.length === 0 && (
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                          Nadie ha comentado aún.
                        </Typography>
                      )}
                      <Stack spacing={1.5} sx={{ mb: 2 }}>
                        {comentarios.map((c) => (
                          <Box key={c.id}>
                            <Typography variant="subtitle2">{nombreAutor(c)}</Typography>
                            <Typography variant="body2">{c.cuerpo}</Typography>
                            <Typography variant="caption" color="text.secondary">
                              {new Date(c.creadoEn).toLocaleString('es-MX')}
                            </Typography>
                          </Box>
                        ))}
                      </Stack>
                      <Box component="form" onSubmit={publicarComentario}>
                        <Stack spacing={1}>
                          <TextField
                            size="small"
                            label="Escribe un comentario"
                            multiline
                            minRows={2}
                            fullWidth
                            value={nuevoComentario}
                            onChange={(e) => setNuevoComentario(e.target.value)}
                          />
                          <Button
                            type="submit"
                            variant="outlined"
                            disabled={enviando || !nuevoComentario.trim()}
                          >
                            Publicar
                          </Button>
                        </Stack>
                      </Box>
                    </CardContent>
                  </Card>
                )}

                {tareaId && yo.rol === 'TUTOR' && (
                  <Card variant="outlined">
                    <CardContent>
                      <Typography variant="subtitle1">Entregar tarea</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                        Marca la entrega por uno de tus hijos vinculados (sin adjuntos en F2).
                      </Typography>
                      <Box component="form" onSubmit={marcarEntrega}>
                        <Stack spacing={1} direction={{ xs: 'column', sm: 'row' }}>
                          <TextField
                            select
                            size="small"
                            label="Alumno"
                            value={alumnoEntregaId}
                            onChange={(e) => setAlumnoEntregaId(e.target.value)}
                            sx={{ minWidth: 220 }}
                          >
                            {hijosTutor.map((h) => (
                              <MenuItem key={h.id} value={h.id}>
                                {h.persona?.nombre ?? h.id}
                              </MenuItem>
                            ))}
                          </TextField>
                          <Button
                            type="submit"
                            variant="contained"
                            disabled={enviando || !alumnoEntregaId || hijosTutor.length === 0}
                          >
                            Marcar entregada
                          </Button>
                        </Stack>
                      </Box>
                    </CardContent>
                  </Card>
                )}
              </>
            )}
          </Stack>
        </Stack>
      )}
    </Stack>
  );
}

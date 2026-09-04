import { Button, Card, CardContent, Stack, Typography } from '@mui/material';
import Link from 'next/link';

/**
 * Ruta que no existe.
 *
 * Va sin `'use client'` a propósito: es HTML estático y no necesita nada del
 * navegador. Ojo con una particularidad de Next: `not-found` de la raíz se
 * renderiza dentro del layout raíz, así que hereda el chasis y el menú — que
 * es justo lo que hace falta, porque el 404 más probable aquí no es alguien
 * tecleando una URL a mano, sino un enlace viejo de un correo a los tutores.
 */
export default function NoEncontrado() {
  return (
    <Stack spacing={3}>
      <Typography variant="h2" component="h1">
        Esa página no existe
      </Typography>
      <Card>
        <CardContent>
          <Stack spacing={2} alignItems="flex-start">
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', maxWidth: '52ch' }}>
              La dirección no corresponde a ninguna pantalla del panel. Si llegaste desde un
              enlace de un correo del colegio, es probable que sea de un ciclo anterior.
              También puede ser que la pantalla exista pero tu rol no la vea: en ese caso
              no aparece en el menú.
            </Typography>
            <Button variant="contained" component={Link} href="/">
              Ir al inicio
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}

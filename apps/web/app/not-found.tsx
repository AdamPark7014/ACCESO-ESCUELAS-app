import { Box, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import Link from 'next/link';
import SearchOffIcon from '@mui/icons-material/SearchOffOutlined';
import HomeIcon from '@mui/icons-material/HomeOutlined';

/**
 * 404. Explica las tres causas reales (enlace viejo, rol sin acceso, error de
 * dedo) y ofrece dos salidas: el inicio y el buscador. El buscador es la
 * paleta de comandos del chasis, que ya se abre con Ctrl+K o «/» desde
 * cualquier pantalla; aquí solo se dice, porque esta página es de servidor y
 * no puede abrirla ella misma.
 */
export default function NoEncontrado() {
  return (
    <Stack spacing={3}>
      <Typography variant="h2" component="h1">
        Esa página no existe
      </Typography>
      <Card>
        <CardContent>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={3}
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            sx={{ py: { xs: 1, sm: 2 } }}
          >
            <Box
              aria-hidden
              sx={{
                flexShrink: 0,
                width: 64,
                height: 64,
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: 'var(--ae-primario-fondo)',
                color: 'var(--ae-primario-texto)',
                '& svg': { fontSize: 32 },
              }}
            >
              <SearchOffIcon />
            </Box>
            <Stack spacing={2} alignItems="flex-start" sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', maxWidth: '60ch' }}>
                La dirección no corresponde a ninguna pantalla del panel. Si llegaste desde un
                enlace de un correo del colegio, es probable que sea de un ciclo anterior.
                También puede ser que la pantalla exista pero tu rol no la vea: en ese caso no
                aparece en el menú.
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Para buscar una pantalla por su nombre pulsa{' '}
                <Box
                  component="kbd"
                  sx={{
                    px: 0.75,
                    py: 0.125,
                    fontFamily: 'var(--ae-fuente-mono)',
                    fontSize: 'var(--ae-texto-xs)',
                    border: '1px solid var(--ae-borde-fuerte)',
                    borderRadius: 'var(--ae-radio-sm)',
                    bgcolor: 'var(--ae-superficie-hundida)',
                    color: 'var(--ae-texto)',
                  }}
                >
                  Ctrl K
                </Box>{' '}
                o usa la lupa del menú.
              </Typography>
              <Button variant="contained" component={Link} href="/" startIcon={<HomeIcon />}>
                Ir al inicio
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}

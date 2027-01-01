'use client';

import * as React from 'react';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import type { SxProps, Theme } from '@mui/material/styles';
import { esES } from '@mui/x-date-pickers/locales';
import dayjs from 'dayjs';
import 'dayjs/locale/es-mx';

/**
 * Fecha que SIEMPRE se lee día/mes/año.
 *
 * `<input type="date">` la pinta el navegador con SU idioma: en un Chrome en inglés el 16 de diciembre sale
 * «12/16/2026» y una secretaria lo lee como fecha imposible o, peor, el 3 de abril como 4 de marzo. Aquí el
 * formato lo pone la pantalla, no el equipo. Entra y sale «YYYY-MM-DD», igual que el campo nativo, para que
 * cambiar uno por otro no toque nada más.
 */
export function CampoFecha({
  label,
  value,
  onChange,
  fullWidth,
  size,
  ariaLabel,
  min,
  max,
  ancho,
  error,
  helperText,
  disabled,
  required,
  sx,
}: {
  /** Sin etiqueta visible hace falta `ariaLabel`. */
  label?: string;
  value: string;
  onChange: (iso: string) => void;
  fullWidth?: boolean;
  size?: 'small' | 'medium';
  ariaLabel?: string;
  min?: string;
  max?: string;
  /** Ancho fijo en px, para cuando va en una fila de botones y no debe estirarse. */
  ancho?: number;
  error?: boolean;
  helperText?: React.ReactNode;
  disabled?: boolean;
  required?: boolean;
  sx?: SxProps<Theme>;
}) {
  const dia = value ? dayjs(value, 'YYYY-MM-DD') : null;
  return (
    <LocalizationProvider
      dateAdapter={AdapterDayjs}
      adapterLocale="es-mx"
      // Vacío dice «DD/MM/AAAA» y los botones del calendario van en español.
      localeText={esES.components.MuiLocalizationProvider.defaultProps.localeText}
    >
      <DatePicker
        label={label}
        format="DD/MM/YYYY"
        value={dia?.isValid() ? dia : null}
        minDate={min ? dayjs(min) : undefined}
        maxDate={max ? dayjs(max) : undefined}
        disabled={disabled}
        // En pantalla angosta siempre el calendario de teléfono: se abre tocando el campo, sin un botón más por
        // fecha (en Pagos eran dos controles de sobra) y con días que un dedo sí atina.
        desktopModeMediaQuery="@media (pointer: fine) and (min-width: 600px)"
        // Sale una fecha completa o, si la borran, vacío (igual que el campo nativo). A medio teclear, nada.
        onChange={(d) => {
          if (d === null) onChange('');
          else if (d.isValid()) onChange(d.format('YYYY-MM-DD'));
        }}
        slotProps={{
          // «Desde» y «Hasta» juntos sonaban igual en el lector de pantalla: el botón dice de qué fecha es.
          openPickerButton: { 'aria-label': `Elegir fecha: ${label ?? ariaLabel ?? 'fecha'}` },
          // El calendario de teléfono trae días de 36 px; para tocar hacen falta 44.
          mobilePaper: {
            sx: {
              '& .MuiPickersDay-root, & .MuiDayCalendar-weekDayLabel': { width: 44, height: 44, margin: 0 },
              '& .MuiPickersSlideTransition-root': { minHeight: 44 * 6 + 8 },
              '& .MuiDateCalendar-root': { height: 'auto', maxHeight: 'none' },
            },
          },
          textField: {
            size,
            fullWidth,
            sx: ancho ? { width: ancho } : sx,
            error,
            helperText,
            required,
            InputLabelProps: { shrink: true },
            // Siempre con nombre propio: en teléfono el campo es el que abre el calendario, y «Desde» y «Hasta»
            // juntos sonaban igual en el lector de pantalla.
            inputProps: { 'aria-label': ariaLabel ?? label },
          },
        }}
      />
    </LocalizationProvider>
  );
}

import {
  enFranja,
  orquestarPaso,
  PLANTILLAS,
  validarRegla,
  type PasoParaOrquestar,
  type ReglaAcceso,
} from './orquestacion';

const regla = (r: Partial<ReglaAcceso> & Pick<ReglaAcceso, 'id' | 'efecto'>): ReglaAcceso => ({
  nombre: r.id,
  activa: true,
  prioridad: 0,
  tiposPersona: [],
  niveles: [],
  grupoIds: [],
  personaIds: [],
  puertaIds: [],
  sentido: 'CUALQUIERA',
  diasSemana: [],
  horaDesde: null,
  horaHasta: null,
  vigenteDesde: null,
  vigenteHasta: null,
  calendario: 'SIEMPRE',
  toleranciaMin: null,
  severidad: 'ATENCION',
  mensaje: null,
  ...r,
});

const paso = (p: Partial<PasoParaOrquestar> = {}): PasoParaOrquestar => ({
  personaId: 'p-ana',
  tipoPersona: 'ALUMNO',
  nivel: 'PRIMARIA',
  grupoId: 'g-3a',
  puertaId: 'puerta-norte',
  sentido: 'ENTRADA',
  fecha: '2026-11-24',
  hora: '08:10',
  diaSemana: 2,
  diaNoLaborable: false,
  clasificacionBase: 'RETARDO',
  minutosTarde: 10,
  ...p,
});

describe('orquestación de acceso', () => {
  describe('sin reglas', () => {
    it('respeta el veredicto del motor y avisa al tutor', () => {
      const d = orquestarPaso(paso(), []);
      expect(d.clasificacion).toBe('RETARDO');
      expect(d.clasificacionAjustada).toBe(false);
      expect(d.avisarTutor).toBe(true);
      expect(d.alertas).toEqual([]);
      expect(d.traza).toEqual([]);
    });

    it('nunca avisa a tutores por el paso de un docente', () => {
      const d = orquestarPaso(
        paso({ tipoPersona: 'DOCENTE', nivel: null, clasificacionBase: null }),
        [],
      );
      expect(d.avisarTutor).toBe(false);
    });
  });

  describe('puntualidad: solo se relaja', () => {
    it('la tolerancia convierte un retardo dentro del margen en entrada', () => {
      const d = orquestarPaso(paso({ minutosTarde: 10 }), [
        regla({ id: 'lluvia', efecto: 'TOLERANCIA_ENTRADA', toleranciaMin: 15 }),
      ]);
      expect(d.clasificacion).toBe('ENTRADA');
      expect(d.clasificacionAjustada).toBe(true);
      expect(d.reglasAplicadas).toEqual(['lluvia']);
      expect(d.traza[0].motivo).toMatch(/10 min tarde, dentro de la tolerancia de 15/);
    });

    it('fuera del margen sigue siendo retardo y la traza dice por qué', () => {
      const d = orquestarPaso(paso({ minutosTarde: 40 }), [
        regla({ id: 'lluvia', efecto: 'TOLERANCIA_ENTRADA', toleranciaMin: 15 }),
      ]);
      expect(d.clasificacion).toBe('RETARDO');
      expect(d.reglasAplicadas).toEqual([]);
      expect(d.traza[0].motivo).toMatch(/sigue siendo retardo/);
    });

    it('entre tolerancias manda la más generosa', () => {
      const d = orquestarPaso(paso({ minutosTarde: 25 }), [
        regla({ id: 'corta', efecto: 'TOLERANCIA_ENTRADA', toleranciaMin: 10, prioridad: 9 }),
        regla({ id: 'larga', efecto: 'TOLERANCIA_ENTRADA', toleranciaMin: 30 }),
      ]);
      expect(d.clasificacion).toBe('ENTRADA');
      expect(d.reglasAplicadas).toEqual(['larga']);
    });

    it('el permiso de retardo gana a la tolerancia', () => {
      const d = orquestarPaso(paso({ minutosTarde: 90 }), [
        regla({ id: 'tol', efecto: 'TOLERANCIA_ENTRADA', toleranciaMin: 10 }),
        regla({ id: 'terapia', efecto: 'EXIMIR_RETARDO', personaIds: ['p-ana'] }),
      ]);
      expect(d.clasificacion).toBe('ENTRADA');
      expect(d.reglasAplicadas).toEqual(['terapia']);
    });

    it('jamás endurece: una entrada puntual sigue puntual y NINGUNA sigue sin contar', () => {
      const todas = [
        regla({ id: 'tol', efecto: 'TOLERANCIA_ENTRADA', toleranciaMin: 10 }),
        regla({ id: 'ex', efecto: 'EXIMIR_RETARDO' }),
        regla({ id: 'al', efecto: 'ALERTA_PASO' }),
      ];
      expect(orquestarPaso(paso({ clasificacionBase: 'ENTRADA', minutosTarde: null }), todas).clasificacion).toBe(
        'ENTRADA',
      );
      expect(orquestarPaso(paso({ clasificacionBase: 'NINGUNA', minutosTarde: null }), todas).clasificacion).toBe(
        'NINGUNA',
      );
      expect(orquestarPaso(paso({ clasificacionBase: null, minutosTarde: null }), todas).clasificacion).toBeNull();
    });

    it('una salida sigue siendo salida aunque haya reglas de entrada (ADR-0010)', () => {
      const d = orquestarPaso(
        paso({ sentido: 'SALIDA', clasificacionBase: 'SALIDA', minutosTarde: null }),
        [regla({ id: 'ex', efecto: 'EXIMIR_RETARDO' })],
      );
      expect(d.clasificacion).toBe('SALIDA');
    });
  });

  describe('alertas de salida', () => {
    const vigilancia = regla({
      id: 'vigila',
      nombre: 'Salida en horario de clase',
      efecto: 'ALERTA_SALIDA',
      sentido: 'SALIDA',
      horaDesde: '08:00',
      horaHasta: '13:00',
      severidad: 'URGENTE',
    });
    const salida = paso({ sentido: 'SALIDA', hora: '10:30', clasificacionBase: 'SALIDA', minutosTarde: null });

    it('una salida en horario de clase levanta alerta, pero la salida sigue libre', () => {
      const d = orquestarPaso(salida, [vigilancia]);
      expect(d.clasificacion).toBe('SALIDA');
      expect(d.alertas).toHaveLength(1);
      expect(d.alertas[0]).toMatchObject({
        codigo: 'SALIDA_NO_AUTORIZADA',
        severidad: 'URGENTE',
        reglaId: 'vigila',
      });
      expect(d.alertas[0].mensaje).toMatch(/10:30/);
    });

    it('fuera de la franja no hay alerta', () => {
      const d = orquestarPaso({ ...salida, hora: '14:05' }, [vigilancia]);
      expect(d.alertas).toEqual([]);
      expect(d.traza[0].motivo).toMatch(/fuera de 08:00–13:00/);
    });

    it('un permiso de salida apaga la alerta, sin importar la prioridad', () => {
      const permiso = regla({
        id: 'cita',
        nombre: 'Cita médica de Ana',
        efecto: 'AUTORIZAR_SALIDA',
        personaIds: ['p-ana'],
        vigenteDesde: '2026-11-24',
        vigenteHasta: '2026-11-24',
        prioridad: -5,
      });
      const d = orquestarPaso(salida, [{ ...vigilancia, prioridad: 100 }, permiso]);
      expect(d.alertas).toEqual([]);
      expect(d.reglasAplicadas).toEqual(['cita']);
      expect(d.traza.find((t) => t.reglaId === 'vigila')?.motivo).toMatch(/Cita médica de Ana/);
    });

    it('el permiso de otro día no sirve', () => {
      const permiso = regla({
        id: 'cita',
        efecto: 'AUTORIZAR_SALIDA',
        personaIds: ['p-ana'],
        vigenteDesde: '2026-11-25',
        vigenteHasta: '2026-11-25',
      });
      const d = orquestarPaso(salida, [vigilancia, permiso]);
      expect(d.alertas).toHaveLength(1);
      expect(d.traza.find((t) => t.reglaId === 'cita')?.motivo).toMatch(/Empieza a regir/);
    });

    it('el permiso de otro alumno no sirve', () => {
      const permiso = regla({ id: 'cita', efecto: 'AUTORIZAR_SALIDA', personaIds: ['p-luis'] });
      expect(orquestarPaso(salida, [vigilancia, permiso]).alertas).toHaveLength(1);
    });
  });

  describe('ámbito y calendario', () => {
    it('filtra por nivel, grupo, puerta, día y tipo de persona', () => {
      const r = regla({
        id: 'r',
        efecto: 'ALERTA_PASO',
        niveles: ['SECUNDARIA'],
      });
      expect(orquestarPaso(paso(), [r]).alertas).toEqual([]);
      expect(orquestarPaso(paso(), [{ ...r, niveles: [], grupoIds: ['g-otro'] }]).alertas).toEqual([]);
      expect(orquestarPaso(paso(), [{ ...r, niveles: [], puertaIds: ['puerta-sur'] }]).alertas).toEqual([]);
      expect(orquestarPaso(paso(), [{ ...r, niveles: [], diasSemana: [6, 7] }]).alertas).toEqual([]);
      expect(orquestarPaso(paso(), [{ ...r, niveles: [], tiposPersona: ['STAFF'] }]).alertas).toEqual([]);
      expect(orquestarPaso(paso(), [{ ...r, niveles: [] }]).alertas).toHaveLength(1);
    });

    it('una regla de nivel no aplica a quien no tiene nivel (personal)', () => {
      const r = regla({ id: 'r', efecto: 'ALERTA_PASO', niveles: ['PRIMARIA'] });
      const d = orquestarPaso(paso({ tipoPersona: 'STAFF', nivel: null, grupoId: null }), [r]);
      expect(d.alertas).toEqual([]);
    });

    it('solo-no-laborables aplica en festivo y no en día de clases', () => {
      const r = regla({ id: 'r', efecto: 'ALERTA_PASO', calendario: 'SOLO_NO_LABORABLES' });
      expect(orquestarPaso(paso({ diaNoLaborable: true }), [r]).alertas).toHaveLength(1);
      expect(orquestarPaso(paso({ diaNoLaborable: false }), [r]).alertas).toEqual([]);
    });

    it('una regla apagada no hace nada y lo dice', () => {
      const d = orquestarPaso(paso(), [regla({ id: 'r', efecto: 'EXIMIR_RETARDO', activa: false })]);
      expect(d.clasificacion).toBe('RETARDO');
      expect(d.traza[0]).toMatchObject({ aplico: false, motivo: 'La regla está apagada.' });
    });

    it('franjas que cruzan medianoche y franjas abiertas', () => {
      expect(enFranja('23:30', '21:00', '05:00')).toBe(true);
      expect(enFranja('04:59', '21:00', '05:00')).toBe(true);
      expect(enFranja('12:00', '21:00', '05:00')).toBe(false);
      expect(enFranja('12:00', null, null)).toBe(true);
      expect(enFranja('06:00', '07:00', null)).toBe(false);
      expect(enFranja('06:00', null, '07:00')).toBe(true);
      expect(enFranja('basura', null, null)).toBe(false);
    });
  });

  describe('aviso a tutores', () => {
    it('silenciar apaga el aviso pero no la alerta interna', () => {
      const d = orquestarPaso(paso({ sentido: 'SALIDA', clasificacionBase: 'SALIDA', minutosTarde: null }), [
        regla({ id: 'sil', efecto: 'SILENCIAR_AVISO_TUTOR', sentido: 'SALIDA' }),
        regla({ id: 'al', efecto: 'ALERTA_SALIDA', sentido: 'SALIDA' }),
      ]);
      expect(d.avisarTutor).toBe(false);
      expect(d.alertas).toHaveLength(1);
    });
  });

  describe('orden', () => {
    it('las alertas salen de la más urgente a la menos, y la traza por prioridad', () => {
      const d = orquestarPaso(paso(), [
        regla({ id: 'b-info', efecto: 'ALERTA_PASO', severidad: 'INFO', prioridad: 5 }),
        regla({ id: 'a-urg', efecto: 'ALERTA_PASO', severidad: 'URGENTE', prioridad: 1 }),
      ]);
      expect(d.alertas.map((a) => a.reglaId)).toEqual(['a-urg', 'b-info']);
      expect(d.traza.map((t) => t.reglaId)).toEqual(['b-info', 'a-urg']);
    });
  });

  describe('validación', () => {
    it('acepta todas las plantillas de fábrica salvo el permiso, que exige a quién', () => {
      for (const p of PLANTILLAS) {
        const errores = validarRegla(p.regla);
        if (p.regla.efecto === 'AUTORIZAR_SALIDA') {
          expect(errores).toContain('Un permiso de salida debe decir para quién: alumnos, grupo o nivel.');
        } else {
          expect(errores).toEqual([]);
        }
      }
    });

    it('rechaza configuraciones incoherentes con mensajes claros', () => {
      const e = validarRegla({
        nombre: ' ',
        efecto: 'TOLERANCIA_ENTRADA',
        toleranciaMin: 0,
        horaDesde: '7:30',
        vigenteDesde: '2026-12-01',
        vigenteHasta: '2026-11-01',
        diasSemana: [0, 8],
        sentido: 'SALIDA',
      });
      expect(e).toEqual(
        expect.arrayContaining([
          'Ponle un nombre a la regla.',
          'La hora de inicio va como HH:MM, «07:30».',
          'La vigencia termina antes de empezar.',
          'Los días van del 1 (lunes) al 7 (domingo).',
          'La tolerancia va de 1 a 240 minutos.',
          'La tolerancia y el permiso de retardo solo tienen sentido en entradas.',
        ]),
      );
    });

    it('no existe ningún efecto que retenga o cierre (ADR-0010)', () => {
      const prohibidos = /BLOQUE|CERRAR|NEGAR|RETENER|DENEGAR/;
      for (const p of PLANTILLAS) expect(p.regla.efecto).not.toMatch(prohibidos);
      expect(validarRegla({ nombre: 'x', efecto: 'BLOQUEAR_SALIDA' as never })).toContain(
        'Elige qué hace la regla.',
      );
    });
  });
});

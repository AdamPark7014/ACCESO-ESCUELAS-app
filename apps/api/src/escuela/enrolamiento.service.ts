import { Injectable } from '@nestjs/common';
import { HctService } from '../hikvision/services/hct.service';
import { ConsentimientoService } from './consentimiento.service';

/**
 * Único lugar que puede pedir a HCT un alta con foto.
 * Si no hay consentimiento escrito del tutor, ni siquiera se llama a HCT.
 */
@Injectable()
export class EnrolamientoService {
  constructor(
    private readonly consentimiento: ConsentimientoService,
    private readonly hct: HctService,
  ) {}

  async enrolarRostro(params: {
    tenantId: string;
    alumnoId: string;
    personInfo: Record<string, unknown>;
    photoData?: string;
    photoUrl?: string;
    accessLevelList?: unknown[];
  }) {
    await this.consentimiento.exigirEnrolamiento(params.tenantId, params.alumnoId);
    // person/v1/persons/quick/add — no inventar campos. photoData es Base64;
    // HCT comprime si pasa de ~200K. Nunca persistimos photoData aquí.
    return this.hct.api.altaRapidaPersona({
      personInfo: params.personInfo,
      photoData: params.photoData,
      photoUrl: params.photoUrl,
      accessLevelList: params.accessLevelList,
    });
  }
}

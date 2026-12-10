import {School} from './School';

export class User {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  role?: string;
  celular?: string;
  creditos?: number;
  colegio_id?: School;
  tipo_documento?: string;
  numero_documento?: string;
  nivel_id?: string;
  calificacion?: number;
  valor_hora?: number;
  banco?: string | null;
  tipo_cuenta_bancaria?: 'AHORROS' | 'CORRIENTE' | string | null;
  numero_cuenta_bancaria?: string | null;
  programa_ayo_id?: any;
  califico_hoy?: boolean;
}

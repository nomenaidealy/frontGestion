// Paramètres de politique d'approvisionnement (P1, RG-REF-A08).
import { http } from '../http'

export const politiqueApi = {
  lister: () => http.get('/api/appro/politique'),
  modifier: (cle, valeur) => http.put(`/api/appro/politique/${encodeURIComponent(cle)}`, { valeur }),
}

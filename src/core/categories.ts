// Catégories du cahier de compte. Les identifiants ne doivent jamais changer
// (ils sont dans les sauvegardes) ; les libellés peuvent évoluer.

export type Kind = 'recette' | 'charge' | 'nonded' | 'hors';

export interface Category {
  id: string;
  label: string;
  /** libellé court pour le tableau */
  short: string;
  kind: Kind;
  /** prêt : seuls les intérêts sont déductibles. 'always' = toujours une mensualité, 'optional' = au choix (voiture : prêt ou entretien) */
  loan?: 'always' | 'optional';
  /** mutuelle / prévoyance : contrat Madelin possible */
  madelin?: boolean;
  /** mots-clés (majuscules sans accents) pour proposer la catégorie lors de l'import d'un relevé */
  keywords?: string[];
}

export const CATEGORIES: Category[] = [
  { id: 'soins', label: 'Soins', short: 'Soins', kind: 'recette', keywords: ['CPAM', 'CAISSE PRIMAIRE', 'AMELI', 'ASSURANCE MALADIE', 'MSA', 'MGEN', 'HARMONIE', 'TIERS PAYANT', 'ALMERYS', 'VIAMEDIS', 'SP SANTE', 'ISANTE', 'CNMSS', 'MUTUELLE', 'MUTUALITE'] },

  { id: 'recharge', label: 'Recharge véhicule', short: 'Recharge', kind: 'charge', keywords: ['IONITY', 'ELECTRA', 'TOTALENERGIES', 'TESLA', 'FASTNED', 'CHARGEMAP', 'IZIVIA', 'FREESHOT', 'RECHARGE', 'BORNE', 'CARBURANT'] },
  { id: 'rcp', label: 'RCP', short: 'RCP', kind: 'charge', keywords: ['RCP', 'MACSF', 'MEDICALE DE FRANCE', 'HISCOX'] },
  { id: 'mutuelle', label: 'Mutuelle', short: 'Mutuelle', kind: 'charge', madelin: true, keywords: ['MUTUELLE'] },
  { id: 'prevoyance', label: 'Prévoyance', short: 'Prévoyance', kind: 'charge', madelin: true, keywords: ['PREVOYANCE'] },
  { id: 'materiel', label: 'Matériel', short: 'Matériel', kind: 'charge', keywords: ['PHARMACIE', 'MATERIEL MEDICAL', 'COMPTOIR', 'PAREDES', 'MEDISTORE', 'BASTIDE'] },
  { id: 'voiture', label: 'Voiture (prêt + entretien)', short: 'Voiture', kind: 'charge', loan: 'optional', keywords: ['NORAUTO', 'FEU VERT', 'MIDAS', 'SPEEDY', 'GARAGE', 'CREDIT AUTO', 'DIAC', 'RCI BANQUE'] },
  { id: 'assurance_voiture', label: 'Assurance voiture', short: 'Assur. voiture', kind: 'charge', keywords: ['ASSURANCE AUTO', 'ASSUR AUTO'] },
  { id: 'telephone', label: 'Téléphone / internet', short: 'Tél. / internet', kind: 'charge', keywords: ['ORANGE', 'SFR', 'BOUYGUES', 'FREE MOBILE', 'FREE TELECOM', 'SOSH', 'RED BY SFR'] },
  { id: 'repas', label: 'Repas', short: 'Repas', kind: 'charge', keywords: ['RESTAURANT', 'BOULANGERIE', 'BRASSERIE', 'MCDONALD', 'SUBWAY'] },
  { id: 'loyer', label: 'Loyer du local', short: 'Loyer local', kind: 'charge', keywords: ['LOYER'] },
  { id: 'pret_patientele', label: 'Prêt patientèle', short: 'Prêt patientèle', kind: 'charge', loan: 'always', keywords: ['ECHEANCE PRET', 'ECH PRET'] },
  { id: 'facturiere', label: 'Facturière et rétrocessions', short: 'Facturière / rétro.', kind: 'charge', keywords: ['RETROCESSION', 'FACTURIERE'] },
  { id: 'medicalib', label: 'Medicalib et frais bancaires', short: 'Medicalib / banque', kind: 'charge', keywords: ['MEDICALIB', 'FRAIS', 'COTISATION CARTE', 'COMMISSION', 'ABONNEMENT BANCAIRE', 'AGIOS'] },
  { id: 'tgs', label: 'Comptable TGS', short: 'TGS', kind: 'charge', keywords: ['TGS'] },
  { id: 'urssaf', label: 'URSSAF', short: 'URSSAF', kind: 'charge', keywords: ['URSSAF'] },
  { id: 'carpimko', label: 'CARPIMKO', short: 'CARPIMKO', kind: 'charge', keywords: ['CARPIMKO'] },

  { id: 'impot', label: 'Impôt sur le revenu (prélèvement à la source)', short: 'Impôt (PAS)', kind: 'nonded', keywords: ['DGFIP', 'IMPOT', 'PRELEVEMENT A LA SOURCE', 'FINANCES PUBLIQUES'] },
  { id: 'perso', label: 'Dépenses perso', short: 'Perso', kind: 'nonded' },
  { id: 'cheques_vacances', label: 'Chèques-vacances', short: 'Chèques-vac.', kind: 'nonded', keywords: ['ANCV', 'CHEQUES VACANCES', 'CHEQUE VACANCES'] },
  { id: 'cesu', label: 'CESU', short: 'CESU', kind: 'nonded', keywords: ['CESU', 'PAJEMPLOI'] },
  { id: 'non_identifie', label: 'Non identifié', short: 'Non identifié', kind: 'nonded' },

  { id: 'salaires', label: 'Salaires (que je me verse)', short: 'Salaires', kind: 'hors', keywords: ['SALAIRE', 'VIR PERMANENT', 'VIREMENT PERSO'] },
  { id: 'per', label: 'Versements PER', short: 'PER', kind: 'hors', keywords: [' PER ', 'PLAN EPARGNE RETRAITE', 'EPARGNE RETRAITE'] },
];

export const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<string, Category>;
export const catOf = (id: string): Category => CAT[id] ?? CAT.non_identifie;

export const KIND_LABEL: Record<Kind, string> = {
  recette: 'Recettes',
  charge: 'Charges déductibles',
  nonded: 'Sorties non déductibles',
  hors: 'Hors charges',
};
export const KINDS: Kind[] = ['recette', 'charge', 'nonded', 'hors'];
export const byKind = (k: Kind) => CATEGORIES.filter((c) => c.kind === k);

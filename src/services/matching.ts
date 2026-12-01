import { listSchoolLevels, listSubjects, listVerifiedAvailableTeachers } from '../db/repository.js';
import type { jobOffers, teacherProfiles } from '../db/schema.js';

type JobOfferRow = typeof jobOffers.$inferSelect;
type TeacherProfileRow = typeof teacherProfiles.$inferSelect;

export interface MatchingCriterion {
  label: string;
  score: number;
  max: number;
}

export interface TeacherMatchResult {
  profile: TeacherProfileRow;
  score: number;
  criteria: Record<'subject' | 'level' | 'location' | 'availability' | 'experience', MatchingCriterion>;
  subjects: Array<{ id: number; name: string; slug: string }>;
  schoolLevels: Array<{ id: number; name: string; slug: string }>;
}

export function scoreTeacherForOffer(
  teacher: TeacherProfileRow,
  offer: JobOfferRow,
): TeacherMatchResult['criteria'] {
  const subjectMatch = teacher.subjectIds.includes(offer.subjectId);
  const levelMatch = teacher.schoolLevelIds.includes(offer.schoolLevelId);

  const offerCity = offer.city.trim().toLowerCase();
  const teacherCity = teacher.city.trim().toLowerCase();
  const areas = (teacher.mobilityAreas ?? []).map((a) => a.trim().toLowerCase());

  let geoScore = 0;
  let geoLabel = 'Zone non correspondante';
  if (offerCity !== '' && teacherCity === offerCity) {
    geoScore = 20;
    geoLabel = 'Même ville';
  } else if (offerCity !== '' && areas.includes(offerCity)) {
    geoScore = 16;
    geoLabel = 'Zone de mobilité déclarée';
  } else if (teacherCity !== '') {
    geoScore = 5;
    geoLabel = 'Ville différente';
  }

  let availabilityScore = 0;
  let availabilityLabel = 'Non disponible';
  if (teacher.isAvailable && teacher.availabilities.length > 0) {
    availabilityScore = 15;
    availabilityLabel = 'Disponible, planning renseigné';
  } else if (teacher.isAvailable) {
    availabilityScore = 8;
    availabilityLabel = 'Disponible, planning à préciser';
  }

  const exp = teacher.yearsExperience;
  const expScore = exp >= 5 ? 10 : exp >= 3 ? 8 : exp >= 1 ? 5 : 2;

  return {
    subject: {
      label: subjectMatch ? 'Matière correspondante' : 'Matière différente',
      score: subjectMatch ? 30 : 0,
      max: 30,
    },
    level: {
      label: levelMatch ? 'Niveau correspondant' : 'Niveau différent',
      score: levelMatch ? 25 : 0,
      max: 25,
    },
    location: {
      label: geoLabel,
      score: geoScore,
      max: 20,
    },
    availability: {
      label: availabilityLabel,
      score: availabilityScore,
      max: 15,
    },
    experience: {
      label: `${exp} an(s) d’expérience`,
      score: expScore,
      max: 10,
    },
  };
}

export async function rankTeachersForOffer(offer: JobOfferRow): Promise<TeacherMatchResult[]> {
  const [teachers, allSubjects, allLevels] = await Promise.all([
    listVerifiedAvailableTeachers(),
    listSubjects(),
    listSchoolLevels(),
  ]);

  const subjectMap = new Map(allSubjects.map((s) => [s.id, s]));
  const levelMap = new Map(allLevels.map((l) => [l.id, l]));

  return teachers
    .map((profile) => {
      const criteria = scoreTeacherForOffer(profile, offer);
      const score = Object.values(criteria).reduce((sum, c) => sum + c.score, 0);
      return {
        profile,
        score,
        criteria,
        subjects: profile.subjectIds
          .map((id) => subjectMap.get(id))
          .filter((s): s is NonNullable<typeof s> => Boolean(s)),
        schoolLevels: profile.schoolLevelIds
          .map((id) => levelMap.get(id))
          .filter((l): l is NonNullable<typeof l> => Boolean(l)),
      };
    })
    .sort((a, b) => b.score - a.score);
}

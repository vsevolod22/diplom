import type { CompanyDTO, UserPublicDTO, UsersPublicDTO } from '../../../../src/shared/api/kubb/types';
import type { UserRole } from '../../../../src/shared/constants/roles';
import {
  createCompanyDto,
  createCompanyMemberTransport,
  createCompanyUserDto,
  createUserPublicDto,
  createUsersPublicDto,
  TEST_COMPANY_MEMBER_ID,
  TEST_COMPANY_MEMBER_THREE_ID,
  TEST_COMPANY_MEMBER_TWO_ID,
  type CompanyMemberTransport,
} from '../fixtures/company.fixtures';

export interface CompanyScenarioState {
  company: CompanyDTO;
  lookupUsers: UsersPublicDTO;
}

const createDefaultCompanyScenario = (): CompanyScenarioState => ({
  company: createCompanyDto(),
  lookupUsers: createUsersPublicDto([
    createUserPublicDto({
      id: TEST_COMPANY_MEMBER_ID,
      email: 'member.one@autobrief.test',
      full_name: 'Мария Участник',
      role: 'user',
    }),
    createUserPublicDto({
      id: TEST_COMPANY_MEMBER_TWO_ID,
      email: 'member.two@autobrief.test',
      full_name: 'Илья Разработчик',
      spec: 'Разработчик',
      role: 'user',
    }),
    createUserPublicDto({
      id: TEST_COMPANY_MEMBER_THREE_ID,
      email: 'new.member@autobrief.test',
      full_name: 'Новый Сотрудник',
      spec: 'Дизайнер',
      role: 'user',
    }),
  ]),
});

let companyScenarioState = createDefaultCompanyScenario();

const createScenarioUuid = (seed: number) => {
  return `99999999-9999-4999-8999-${String(seed).padStart(12, '0')}`;
};

const getMembers = (): CompanyMemberTransport[] => {
  return (companyScenarioState.company.members ?? []) as unknown as CompanyMemberTransport[];
};

const setMembers = (members: CompanyMemberTransport[]) => {
  companyScenarioState = {
    ...companyScenarioState,
    company: {
      ...companyScenarioState.company,
      members: members as unknown as CompanyDTO['members'],
    },
  };
};

export const getCompanyScenario = () => companyScenarioState;

export const resetCompanyScenario = () => {
  companyScenarioState = createDefaultCompanyScenario();
};

export const patchCompanyScenario = (patch: Partial<CompanyScenarioState>) => {
  companyScenarioState = {
    ...companyScenarioState,
    ...patch,
  };
};

export const setCompanyLookupUsers = (users: UserPublicDTO[]) => {
  companyScenarioState = {
    ...companyScenarioState,
    lookupUsers: createUsersPublicDto(users),
  };
};

export const addCompanyMemberToScenario = ({
  email,
  role,
  spec,
}: {
  email: string;
  role: UserRole;
  spec: string;
}) => {
  const lookupUser = companyScenarioState.lookupUsers.data.find((user) => user.email === email);
  const member = createCompanyMemberTransport({
    id: lookupUser?.id ?? createScenarioUuid(getMembers().length + 1),
    company_id: companyScenarioState.company.id,
    full_name: lookupUser?.full_name ?? email,
    email,
    spec,
    role,
    image_url: lookupUser?.image_url ?? null,
  });

  setMembers([...getMembers(), member]);

  return createCompanyUserDto({
    id: createScenarioUuid(getMembers().length + 100),
    company_id: companyScenarioState.company.id,
    user_id: member.id,
    spec: member.spec,
    role: member.role,
  });
};

export const updateCompanyMemberInScenario = ({
  memberId,
  role,
  spec,
}: {
  memberId: string;
  role: UserRole;
  spec: string;
}) => {
  const members = getMembers();
  const existingMember = members.find((member) => member.id === memberId);

  if (!existingMember) {
    throw new Error(`Не найден участник компании с id "${memberId}"`);
  }

  const updatedMember = {
    ...existingMember,
    role,
    spec,
  };

  setMembers(members.map((member) => (member.id === memberId ? updatedMember : member)));

  return createCompanyUserDto({
    id: createScenarioUuid(200),
    company_id: companyScenarioState.company.id,
    user_id: memberId,
    spec,
    role,
  });
};

export const deleteCompanyMemberFromScenario = ({ memberId }: { memberId: string }) => {
  const members = getMembers();
  const existingMember = members.find((member) => member.id === memberId);

  if (!existingMember) {
    throw new Error(`Не найден участник компании с id "${memberId}"`);
  }

  setMembers(members.filter((member) => member.id !== memberId));

  return createCompanyUserDto({
    id: createScenarioUuid(300),
    company_id: companyScenarioState.company.id,
    user_id: memberId,
    spec: existingMember.spec,
    role: existingMember.role,
  });
};

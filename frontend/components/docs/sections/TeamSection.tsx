import { Mail, User } from "lucide-react";

export type TeamMember = {
  id: string;
  name: string;
  role: string;
  email: string;
  avatar_url?: string;
};

export type TeamData = {
  members: TeamMember[];
};

function MemberCard({ member }: { member: TeamMember }) {
  const initials = member.name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex flex-col items-center rounded-xl border border-[#EDE7DE] bg-white p-6 text-center shadow-sm">
      {member.avatar_url ? (
        <img
          src={member.avatar_url}
          alt={member.name}
          className="mb-4 h-20 w-20 rounded-full object-cover border-2 border-[#EDE7DE]"
        />
      ) : (
        <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-[#172033] text-xl font-semibold text-white">
          {initials || <User className="h-8 w-8 opacity-60" />}
        </div>
      )}

      <h3 className="text-base font-semibold text-[#172033]">{member.name}</h3>
      <p className="mt-1 text-sm text-[#7A7060]">{member.role}</p>

      {member.email && (
        <a
          href={`mailto:${member.email}`}
          className="mt-3 flex items-center gap-1.5 text-xs text-[#9A9080] transition-colors hover:text-[#524A3E]"
        >
          <Mail className="h-3.5 w-3.5" />
          {member.email}
        </a>
      )}
    </div>
  );
}

export function TeamSection({ data }: { data: TeamData }) {
  if (!data?.members?.length) {
    return (
      <section id="team" className="scroll-mt-24 py-16 border-b border-[#EDE7DE]">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#9A9080] mb-3">Team</p>
        <h2 className="text-3xl font-semibold text-[#172033] mb-4">The Team</h2>
        <p className="text-[#9A9080]">Team information coming soon.</p>
      </section>
    );
  }

  return (
    <section id="team" className="scroll-mt-24 py-16 border-b border-[#EDE7DE]">
      <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#9A9080]">10 / Team</p>
      <h2 className="mb-2 text-3xl font-semibold text-[#172033]">Built by builders</h2>
      <p className="mb-10 text-base leading-7 text-[#524A3E]">
        A team of engineers who&apos;ve shipped production software — now building the intelligence layer for Bangladesh&apos;s next generation of retailers.
      </p>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {data.members.map((member) => (
          <MemberCard key={member.id} member={member} />
        ))}
      </div>
    </section>
  );
}

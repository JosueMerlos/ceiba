module Access
  module Team
    # Takes one access away; the person keeps the others.
    module RemoveMember
      def self.call(actor_id:, membership_id:)
        membership = LockedMembership.call(actor_id:, membership_id:)
        before = LockedMembership.summary(membership)
        membership.destroy!
        Audit.record(action: "membership.revoked", subject: membership, before:)
      end
    end
  end
end

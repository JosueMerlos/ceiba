module Access
  module Team
    # Takes one access away; the person keeps the others.
    module RemoveMember
      def self.call(actor_id:, membership_id:)
        remove!(LockedMembership.call(actor_id:, membership_id:))
      end

      # Every membership that goes away leaves its audit trail.
      def self.remove!(membership)
        before = LockedMembership.summary(membership)
        membership.destroy!
        Audit.record(action: "membership.revoked", subject: membership, before:)
      end
    end
  end
end

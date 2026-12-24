import React from "react";

export const SettingCard: React.FC<{ title: string; children: React.ReactNode }> = ({
	title,
	children,
}) => (
	<section className="cvh-settings-section">
		<h3>{title}</h3>
		{children}
	</section>
);

export const SettingRow: React.FC<{
	name: string;
	desc?: string;
	control: React.ReactNode;
}> = ({ name, desc, control }) => (
	<div className="cvh-setting-row">
		<div className="cvh-setting-info">
			<div className="cvh-setting-name">{name}</div>
			{desc && <div className="cvh-setting-desc">{desc}</div>}
		</div>
		<div className="cvh-setting-control">{control}</div>
	</div>
);
